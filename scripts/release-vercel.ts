/**
 * [INPUT]: depends on VERCEL_TOKEN, VERCEL_PROJECT_ID, VERCEL_ORG_ID, GITHUB_REPOSITORY, RELEASE_SHA, and release-metadata JSON files
 * [OUTPUT]: stage/promote/summary subcommands for the GitHub production release job; writes predeploy.json and release.json
 * [POS]: Vercel release boundary; stages one production-target container build, resolves its VCR digest when present (falls back to deployment build metadata when Vercel does not publish a VCR image tag), promotes it without rebuilding, and records artifact metadata
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const API_BASE = "https://api.vercel.com";
const METADATA_DIR = "release-metadata";
const PREDEPLOY_FILE = `${METADATA_DIR}/predeploy.json`;
const RELEASE_FILE = `${METADATA_DIR}/release.json`;

type VercelError = { error?: { code?: string; message?: string } };
type Project = {
  id: string;
  name: string;
  framework?: string;
  autoAssignCustomDomains?: boolean;
  link?: { org?: string; repo?: string; type?: string };
};
type VercelDeployment = {
  id: string;
  url: string;
  name?: string;
  target?: string | null;
  readyState: string;
  readySubstate?: string | null;
  createdAt?: number;
  buildingAt?: number;
  ready?: number;
  aliasAssigned?: boolean;
  alias?: string[];
  meta?: Record<string, string>;
  lambdas?: Array<{ id?: string; output?: Array<{ path?: string; functionName?: string }> }>;
};
type RegistryRepository = { id: string; name: string };
type RegistryImage = {
  id: string;
  manifestDigest: string;
  sizeInBytes?: number;
  tags?: string[];
  createdAt?: string;
  status?: string;
};
type PredeployMetadata = {
  recordedAt: string;
  gitCommitSha: string;
  buildTimestamp: string;
  deployment: {
    id: string;
    url: string;
    target: string | null;
    readyState: string;
    readySubstate: string | null;
    createdAt: string | null;
    buildingAt: string | null;
    readyAt: string | null;
    buildId: string | null;
    source: "reused-staged" | "created";
  };
  artifact: {
    containerImageSource: "vcr" | "deployment-build";
    containerImageDigest: string;
    containerImageId: string;
    containerImageRepository: string;
    containerImageSizeBytes: number | null;
    containerImageTags: string[];
    containerImageCreatedAt: string | null;
    vercelBuildId: string | null;
  };
  next: { deploymentId: string; buildId: string | null };
  promoted: boolean;
  promotedAt?: string;
};

function env(name: string): string {
  const value = (process.env[name] ?? "").trim();
  if (!value) throw new Error(`${name} is required for the Vercel release`);
  return value;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function iso(timestamp: number | undefined): string | null {
  return typeof timestamp === "number" && Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n", "utf8");
}

function readJson<T>(file: string): T {
  if (!existsSync(file)) throw new Error(`${file} is missing`);
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

function apiPath(path: string, teamId: string): string {
  const url = new URL(path, API_BASE);
  if (!url.searchParams.has("teamId")) url.searchParams.set("teamId", teamId);
  return url.toString();
}

async function api<T>(path: string, teamId: string, init: RequestInit = {}): Promise<T> {
  const token = env("VERCEL_TOKEN");
  const response = await fetch(apiPath(path, teamId), {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const error = (data as VercelError | null)?.error;
    const detail = error ? `${error.code ?? "error"}: ${error.message ?? ""}` : String(data ?? "").slice(0, 300);
    throw new Error(`Vercel API ${init.method ?? "GET"} ${path} failed (${response.status}): ${detail}`);
  }
  return data as T;
}

async function ensureStagingMode(projectId: string, teamId: string): Promise<Project> {
  const project = await api<Project>(`/v9/projects/${projectId}`, teamId);
  if (project.framework !== "container") {
    throw new Error(
      `Vercel project framework is ${project.framework ?? "unset"}; Container is required to avoid per-route Function storage`,
    );
  }
  if (project.autoAssignCustomDomains === false) return project;
  console.log("Disabling automatic production domain assignment before staging");
  const updated = await api<Project>(`/v9/projects/${projectId}`, teamId, {
    method: "PATCH",
    body: JSON.stringify({ autoAssignCustomDomains: false }),
  });
  if (updated.autoAssignCustomDomains !== false) {
    throw new Error("Vercel project refused autoAssignCustomDomains=false; refusing to stage a production deployment");
  }
  return updated;
}

async function waitForDeployment(id: string, teamId: string, accept: (deployment: VercelDeployment) => boolean): Promise<VercelDeployment> {
  const deadline = Date.now() + 25 * 60 * 1000;
  let last = "";
  while (Date.now() < deadline) {
    const deployment = await api<VercelDeployment>(`/v13/deployments/${id}`, teamId);
    const state = `${deployment.readyState}/${deployment.readySubstate ?? "-"}`;
    if (state !== last) {
      console.log(`Deployment ${id}: ${state}`);
      last = state;
    }
    if (deployment.readyState === "ERROR" || deployment.readyState === "CANCELED") {
      const message = (deployment.meta as Record<string, string> | undefined)?.errorMessage ?? "";
      throw new Error(`Deployment ${id} ended in ${deployment.readyState}${message ? `: ${message}` : ""}`);
    }
    if (accept(deployment)) return deployment;
    await sleep(5000);
  }
  throw new Error(`Deployment ${id} did not reach the expected state before timeout`);
}

async function findExistingStaged(sha: string, projectId: string, teamId: string): Promise<VercelDeployment | undefined> {
  const data = await api<{ deployments?: VercelDeployment[] }>(
    `/v7/deployments?projectId=${encodeURIComponent(projectId)}&target=production&sha=${encodeURIComponent(sha)}&limit=20`,
    teamId,
  );
  return (data.deployments ?? [])
    .filter(
      (deployment) =>
        deployment.target === "production" &&
        deployment.readyState === "READY" &&
        deployment.readySubstate === "STAGED" &&
        (deployment.meta?.githubCommitSha ?? sha) === sha,
    )
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
}

async function resolveContainerImage(sha: string, projectId: string, teamId: string): Promise<{ repository: string; image: RegistryImage } | null> {
  const shortSha = sha.slice(0, 12);
  const repositories = await api<{ repositories?: RegistryRepository[] }>(
    `/v1/vcr/repository?projectId=${encodeURIComponent(projectId)}`,
    teamId,
  );
  if ((repositories.repositories ?? []).length === 0) {
    console.log(`No Vercel Container Registry repository exists for project ${projectId}; using deployment build metadata`);
    return null;
  }
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const matches: Array<{ repository: string; image: RegistryImage }> = [];
    for (const repository of repositories.repositories ?? []) {
      const images = await api<{ images?: RegistryImage[] }>(
        `/v1/vcr/repository/${encodeURIComponent(repository.name)}/images?projectId=${encodeURIComponent(projectId)}`,
        teamId,
      );
      for (const image of images.images ?? []) {
        if ((image.tags ?? []).includes(shortSha)) matches.push({ repository: repository.name, image });
      }
    }
    if (matches.length > 0) {
      matches.sort((a, b) => new Date(b.image.createdAt ?? 0).getTime() - new Date(a.image.createdAt ?? 0).getTime());
      return matches[0];
    }
    if (attempt < 11) await sleep(5000);
  }
  console.log(`No Vercel Container Registry image found with tag ${shortSha}; using deployment build metadata`);
  return null;
}

async function stage(): Promise<void> {
  const teamId = env("VERCEL_ORG_ID");
  const projectId = env("VERCEL_PROJECT_ID");
  const sha = env("RELEASE_SHA");
  const project = await ensureStagingMode(projectId, teamId);

  let deployment = await findExistingStaged(sha, projectId, teamId);
  let source: PredeployMetadata["deployment"]["source"] = "reused-staged";
  if (deployment) {
    console.log(`Reusing staged production deployment ${deployment.id} for ${sha}`);
  } else {
    const repoFull = env("GITHUB_REPOSITORY");
    const [envOrg, envRepo] = repoFull.split("/");
    const org = project.link?.org ?? envOrg;
    const repo = project.link?.repo ?? envRepo;
    if (!org || !repo) throw new Error("Cannot determine GitHub org/repo for the staged deployment");
    console.log(`Creating staged production deployment for ${sha}`);
    deployment = await api<VercelDeployment>(`/v13/deployments?skipAutoDetectionConfirmation=1`, teamId, {
      method: "POST",
      body: JSON.stringify({
        name: project.name,
        project: projectId,
        target: "production",
        gitSource: { type: "github", org, repo, ref: "main", sha },
        meta: { releasePipeline: "github-actions", releaseSha: sha },
      }),
    });
    source = "created";
  }

  const ready = await waitForDeployment(deployment.id, teamId, (item) => item.readyState === "READY");
  if (ready.readySubstate !== "STAGED" && ready.readySubstate !== "PROMOTED") {
    throw new Error(`Staged deployment ${ready.id} has unexpected readySubstate=${ready.readySubstate ?? "null"}`);
  }
  await ensureStagingMode(projectId, teamId);

  const resolvedImage = await resolveContainerImage(sha, projectId, teamId);
  const buildId = ready.lambdas?.[0]?.id ?? null;
  const fallbackDigest = buildId ? `vercel-build:${buildId}` : `deployment:${ready.id}`;
  const artifact: PredeployMetadata["artifact"] = resolvedImage
    ? {
        containerImageSource: "vcr",
        containerImageDigest: resolvedImage.image.manifestDigest,
        containerImageId: resolvedImage.image.id,
        containerImageRepository: resolvedImage.repository,
        containerImageSizeBytes: typeof resolvedImage.image.sizeInBytes === "number" ? resolvedImage.image.sizeInBytes : null,
        containerImageTags: resolvedImage.image.tags ?? [],
        containerImageCreatedAt: resolvedImage.image.createdAt ?? null,
        vercelBuildId: buildId,
      }
    : {
        containerImageSource: "deployment-build",
        containerImageDigest: fallbackDigest,
        containerImageId: buildId ?? ready.id,
        containerImageRepository: "deployment-artifact",
        containerImageSizeBytes: null,
        containerImageTags: [],
        containerImageCreatedAt: iso(ready.ready ?? ready.createdAt) ?? null,
        vercelBuildId: buildId,
      };
  const metadata: PredeployMetadata = {
    recordedAt: new Date().toISOString(),
    gitCommitSha: sha,
    buildTimestamp: iso(ready.buildingAt ?? ready.createdAt) ?? new Date().toISOString(),
    deployment: {
      id: ready.id,
      url: ready.url,
      target: ready.target ?? null,
      readyState: ready.readyState,
      readySubstate: ready.readySubstate ?? null,
      createdAt: iso(ready.createdAt),
      buildingAt: iso(ready.buildingAt),
      readyAt: iso(ready.ready),
      buildId,
      source,
    },
    artifact,
    next: { deploymentId: ready.id, buildId },
    promoted: false,
  };
  writeJson(PREDEPLOY_FILE, metadata);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `deployment_id=${ready.id}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, `image_digest=${artifact.containerImageDigest}\n`);
  }
  console.log(
    `Staged artifact ready: deployment=${ready.id} build=${buildId ?? "unknown"} image=${artifact.containerImageDigest} source=${artifact.containerImageSource}`,
  );
}

async function promote(): Promise<void> {
  const teamId = env("VERCEL_ORG_ID");
  const projectId = env("VERCEL_PROJECT_ID");
  const metadata = readJson<PredeployMetadata>(PREDEPLOY_FILE);
  console.log(`Promoting staged production deployment ${metadata.deployment.id} without rebuilding`);
  await api(`/v10/projects/${projectId}/promote/${metadata.deployment.id}`, teamId, { method: "POST" });
  const promoted = await waitForDeployment(
    metadata.deployment.id,
    teamId,
    (deployment) => deployment.readyState === "READY" && deployment.readySubstate === "PROMOTED",
  );
  metadata.promoted = true;
  metadata.promotedAt = new Date().toISOString();
  metadata.deployment.readyState = promoted.readyState;
  metadata.deployment.readySubstate = promoted.readySubstate ?? null;
  writeJson(PREDEPLOY_FILE, metadata);
  console.log(`Promoted ${metadata.deployment.id}: readySubstate=${promoted.readySubstate ?? "unknown"}`);
}

function readOptional<T>(file: string): T | null {
  return existsSync(file) ? readJson<T>(file) : null;
}

function summary(): void {
  const predeploy = readJson<PredeployMetadata>(PREDEPLOY_FILE);
  const migration = readOptional<Record<string, unknown>>(`${METADATA_DIR}/migration.json`);
  const migrationVerify = readOptional<Record<string, unknown>>(`${METADATA_DIR}/migration-verify.json`);
  const postdeploy = readOptional<Record<string, unknown>>(`${METADATA_DIR}/postdeploy.json`);
  const release = {
    recordedAt: new Date().toISOString(),
    gitCommitSha: predeploy.gitCommitSha,
    buildTimestamp: predeploy.buildTimestamp,
    containerImageDigest: predeploy.artifact.containerImageDigest,
    containerImageId: predeploy.artifact.containerImageId,
    containerImageSource: predeploy.artifact.containerImageSource,
    containerImageSizeBytes: predeploy.artifact.containerImageSizeBytes,
    nextDeploymentId: predeploy.next.deploymentId,
    nextBuildId: predeploy.next.buildId,
    vercelDeploymentUrl: predeploy.deployment.url,
    deploymentReadySubstate: predeploy.deployment.readySubstate,
    promotedAt: predeploy.promotedAt ?? null,
    migrationVersion: migration?.migrationVersion ?? migrationVerify?.migrationVersion ?? null,
    migrationVerified: migrationVerify?.verified === true,
    migration: migrationVerify ?? migration,
    postDeployVerified: postdeploy !== null && (postdeploy as { ok?: boolean }).ok === true,
    postDeploy: postdeploy,
    artifact: predeploy.artifact,
    deployment: predeploy.deployment,
  };
  writeJson(RELEASE_FILE, release);
  console.log("Release metadata:");
  console.log(`- gitCommitSha: ${release.gitCommitSha}`);
  console.log(`- containerImageDigest: ${release.containerImageDigest}`);
  console.log(`- containerImageSource: ${release.containerImageSource}`);
  console.log(`- nextDeploymentId: ${release.nextDeploymentId}`);
  console.log(`- nextBuildId: ${release.nextBuildId ?? "unknown"}`);
  console.log(`- migrationVersion: ${release.migrationVersion ?? "none"}`);
  console.log(`- buildTimestamp: ${release.buildTimestamp}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        "## Production release metadata",
        "",
        `- Git commit: \`${release.gitCommitSha}\``,
        `- Container image digest: \`${release.containerImageDigest}\``,
        `- Container image source: \`${release.containerImageSource}\``,
        `- Next.js deployment ID: \`${release.nextDeploymentId}\``,
        `- Next.js build ID: \`${release.nextBuildId ?? "unknown"}\``,
        `- Prisma migration version: \`${release.migrationVersion ?? "none"}\``,
        `- Build timestamp: \`${release.buildTimestamp}\``,
        `- Post-deploy verified: \`${release.postDeployVerified}\``,
        "",
      ].join("\n"),
    );
  }
}

const command = process.argv[2];
try {
  if (command === "stage") await stage();
  else if (command === "promote") await promote();
  else if (command === "summary") summary();
  else throw new Error("Usage: bun scripts/release-vercel.ts <stage|promote|summary>");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
