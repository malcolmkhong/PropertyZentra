/**
 * Workflow integration test for R2-backed media uploads and public delivery.
 * Real R2 object storage, real Next.js media route, real WebP bytes. No mocks.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import sharp from "sharp";
import { appOrigin } from "../../support/app-client";
import {
  MEDIA_KEY_PREFIX,
  deleteMediaObject,
  listMediaObjects,
  mediaObjectKey,
  saveWebpUpload,
} from "@/lib/media/media";
import { getR2Object, r2Configured } from "@/lib/storage/r2";

const FILE_NAME = `workflow-media-${Date.now()}.webp`;
let bytes: Buffer;

beforeAll(async () => {
  if (!r2Configured()) throw new Error("R2 media credentials are required for the workflow test");
  bytes = await sharp({
    create: { width: 8, height: 8, channels: 4, background: { r: 12, g: 34, b: 56, alpha: 1 } },
  })
    .webp()
    .toBuffer();
});

afterAll(async () => {
  await deleteMediaObject(FILE_NAME).catch(() => undefined);
});

describe("R2 media storage", () => {
  test("uploads to R2, lists the object, and serves it through /api/media", async () => {
    const url = await saveWebpUpload(new Uint8Array(bytes), FILE_NAME, "Workflow image");
    expect(url).toBe(`/api/media/${FILE_NAME}`);
    expect(mediaObjectKey(FILE_NAME)).toBe(`${MEDIA_KEY_PREFIX}${FILE_NAME}`);

    const stored = await getR2Object(mediaObjectKey(FILE_NAME));
    expect(stored).not.toBeNull();
    expect(stored?.contentType).toBe("image/webp");
    expect(stored?.body.byteLength).toBe(bytes.byteLength);

    const listed = await listMediaObjects(30);
    expect(listed.items.some((item) => item.name === FILE_NAME && item.url === url)).toBe(true);

    const response = await fetch(`${appOrigin()}${url}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toContain("immutable");
    const delivered = new Uint8Array(await response.arrayBuffer());
    expect(delivered.byteLength).toBe(bytes.byteLength);
  });

  test("refuses unsafe media file names", async () => {
    const response = await fetch(`${appOrigin()}/api/media/not-a-webp.txt`);
    expect(response.status).toBe(404);
  });
});
