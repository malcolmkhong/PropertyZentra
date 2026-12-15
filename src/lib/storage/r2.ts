/**
 * [INPUT]: depends on @aws-sdk/client-s3 and server env R2_ACCOUNT_ID, R2_BUCKET, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 * [OUTPUT]: exports r2Config, r2Credentials, r2Configured, r2Client, putR2Object, getR2Object, deleteR2Object, listR2Objects
 * [POS]: single server-only Cloudflare R2 boundary; archive and media modules share credential validation and S3 operations
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export type R2Config = { bucket: string; endpoint: string; accountId: string };
export type R2Credentials = { accessKeyId: string; secretAccessKey: string };
export type R2Object = {
  key: string;
  body: Uint8Array;
  contentType: string;
  contentLength: number;
  etag: string | null;
  lastModified: string | null;
  metadata: Record<string, string>;
};
export type R2ObjectSummary = {
  key: string;
  size: number;
  lastModified: string | null;
  etag: string | null;
};

export function r2Config(env: Record<string, string | undefined> = process.env): R2Config | null {
  const bucket = (env.R2_BUCKET ?? "").trim();
  const endpoint = (env.R2_ENDPOINT ?? "").trim();
  const accountId = (env.R2_ACCOUNT_ID ?? "").trim();
  if (!bucket || !endpoint || !accountId) return null;
  return { bucket, endpoint, accountId };
}

export function r2Credentials(env: Record<string, string | undefined> = process.env): R2Credentials | null {
  const accessKeyId = (env.R2_ACCESS_KEY_ID ?? "").trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY ?? "").trim();
  if (!accessKeyId || !secretAccessKey) return null;
  return { accessKeyId, secretAccessKey };
}

export function r2Configured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(r2Config(env) && r2Credentials(env));
}

export function r2Client(env: Record<string, string | undefined> = process.env): {
  client: S3Client;
  bucket: string;
  endpoint: string;
  accountId: string;
} {
  const config = r2Config(env);
  const credentials = r2Credentials(env);
  if (!config || !credentials) throw new Error("Cloudflare R2 storage is not configured");
  return {
    ...config,
    client: new S3Client({
      forcePathStyle: true,
      region: "auto",
      endpoint: config.endpoint,
      credentials,
    }),
  };
}

export async function putR2Object(input: {
  key: string;
  body: Uint8Array | Buffer | string;
  contentType?: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
  serverSideEncryption?: "AES256";
}): Promise<void> {
  const { client, bucket } = r2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: input.key,
      Body: input.body,
      ...(input.contentType ? { ContentType: input.contentType } : {}),
      ...(input.cacheControl ? { CacheControl: input.cacheControl } : {}),
      ...(input.metadata ? { Metadata: input.metadata } : {}),
      ...(input.serverSideEncryption ? { ServerSideEncryption: input.serverSideEncryption } : {}),
    }),
  );
}

export async function getR2Object(key: string): Promise<R2Object | null> {
  const { client, bucket } = r2Client();
  try {
    const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const body = object.Body as { transformToByteArray?: () => Promise<Uint8Array> } | undefined;
    if (!body || typeof body.transformToByteArray !== "function") {
      throw new Error("R2 object body is not readable");
    }
    const bytes = await body.transformToByteArray();
    return {
      key,
      body: bytes,
      contentType: object.ContentType ?? "application/octet-stream",
      contentLength: object.ContentLength ?? bytes.byteLength,
      etag: object.ETag ?? null,
      lastModified: object.LastModified?.toISOString() ?? null,
      metadata: object.Metadata ?? {},
    };
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    const status = (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
    if (name === "NoSuchKey" || name === "NotFound" || status === 404) return null;
    throw error;
  }
}

export async function deleteR2Object(key: string): Promise<void> {
  const { client, bucket } = r2Client();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function listR2Objects(prefix: string): Promise<R2ObjectSummary[]> {
  const { client, bucket } = r2Client();
  const objects: R2ObjectSummary[] = [];
  let continuationToken: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const response = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        MaxKeys: 1000,
        ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
      }),
    );
    for (const item of response.Contents ?? []) {
      if (!item.Key) continue;
      objects.push({
        key: item.Key,
        size: item.Size ?? 0,
        lastModified: item.LastModified?.toISOString() ?? null,
        etag: item.ETag ?? null,
      });
    }
    if (!response.IsTruncated || !response.NextContinuationToken) break;
    continuationToken = response.NextContinuationToken;
  }
  return objects.sort(
    (a, b) => new Date(b.lastModified ?? 0).getTime() - new Date(a.lastModified ?? 0).getTime(),
  );
}
