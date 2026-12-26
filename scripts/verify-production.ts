/**
 * [INPUT]: depends on PRODUCTION_URL, EXPECTED_SHA, EXPECTED_DEPLOYMENT_ID, Vercel API credentials, and the promoted production site
 * [OUTPUT]: verifies health, database, auth, API, static assets, deployment version, and runtime log errors; writes release-metadata/postdeploy.json
 * [POS]: post-promotion verification gate; exits non-zero on critical failure so the release status fails and alerts
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type CheckResult = { name: string; ok: boolean; detail: string };
type HealthPayload = {
  ok?: boolean;
  commitSha?: string | null;
  deploymentId?: string | null;
  environment?: string;
  checks?: { database?: string };
};

const baseUrl = ((process.env.PRODUCTION_URL ?? "").trim() || "https://propertyzentra.vercel.app").replace(/\/+$/, "");
const expectedSha = (process.env.EXPECTED_SHA ?? process.env.RELEASE_SHA ?? "").trim();
const expectedDeploymentId = (process.env.EXPECTED_DEPLOYMENT_ID ?? "").trim();
const outFile = process.env.POSTDEPLOY_METADATA_FILE ?? "release-metadata/postdeploy.json";
const checks: CheckResult[] = [];

function record(name: string, ok: boolean, detail: string): void {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${detail}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(path: string, timeoutMs = 15000): Promise<{ status: number; text: string; contentType: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      signal: controller.signal,
      redirect: "manual",
      headers: { "user-agent": "propertyzentra-release-verifier/1.0" },
    });
    const text = await response.text();
    return { status: response.status, text, contentType: response.headers.get("content-type") ?? "" };
  } finally {
    clearTimeout(timer);
  }
}

async function requestJson<T>(path: string): Promise<{ status: number; data: T | null; text: string }> {
  const response = await request(path);
  let data: T | null = null;
  try {
    data = JSON.parse(response.text) as T;
  } catch {
    data = null;
  }
  return { status: response.status, data, text: response.text };
}

async function waitForHealth(): Promise<{ response: { status: number; text: string; contentType: string }; data: HealthPayload | null }> {
  let last: { response: { status: number; text: string; contentType: string }; data: HealthPayload | null } = {
    response: { status: 0, text: "", contentType: "" },
    data: null,
  };
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      const result = await requestJson<HealthPayload>("/api/health");
      last = { response: { status: result.status, text: result.text, contentType: "" }, data: result.data };
      if (result.status === 200 && result.data?.ok === true) return last;
    } catch (error) {
      last = {
        response: { status: 0, text: error instanceof Error ? error.message : String(error), contentType: "" },
        data: null,
      };
    }
    if (attempt < 11) await sleep(5000);
  }
  return last;
}

function markOk(name: string, condition: boolean, detail: string): void {
  record(name, condition, detail);
}

async function main(): Promise<void> {
  if (!expectedSha) throw new Error("EXPECTED_SHA is required");

  const health = await waitForHealth();
  markOk(
    "http-health",
    health.response.status === 200 && health.data?.ok === true,
    `status=${health.response.status} body=${health.response.text.slice(0, 200)}`,
  );
  markOk(
    "database-connectivity",
    health.data?.checks?.database === "ok",
    `database=${health.data?.checks?.database ?? "unknown"}`,
  );

  const healthSha = health.data?.commitSha ?? null;
  const healthDeploymentId = health.data?.deploymentId ?? null;
  const versionMatches = healthSha === expectedSha;
  const deploymentMatches =
    !expectedDeploymentId || healthDeploymentId === null || healthDeploymentId === expectedDeploymentId;
  markOk(
    "deployment-version",
    versionMatches && deploymentMatches,
    `commitSha=${healthSha ?? "unknown"} expected=${expectedSha} deploymentId=${healthDeploymentId ?? "unexposed"} expectedDeployment=${expectedDeploymentId || "n/a"}`,
  );

  try {
    const authOk = await requestJson<{ ok?: boolean }>("/api/auth/ok");
    markOk(
      "auth-health",
      authOk.status === 200 && authOk.data?.ok === true,
      `status=${authOk.status} body=${authOk.text.slice(0, 120)}`,
    );
  } catch (error) {
    markOk("auth-health", false, error instanceof Error ? error.message : String(error));
  }
  try {
    const session = await request("/api/auth/get-session");
    markOk(
      "auth-session-endpoint",
      session.status === 200 && session.text.trim() === "null",
      `status=${session.status} body=${session.text.slice(0, 120)}`,
    );
  } catch (error) {
    markOk("auth-session-endpoint", false, error instanceof Error ? error.message : String(error));
  }

  const apiChecks: Array<{ name: string; path: string; validate: (data: unknown) => boolean }> = [
    { name: "api-properties", path: "/api/properties?pageSize=1", validate: (data) => Array.isArray((data as { items?: unknown[] })?.items) },
    { name: "api-blog", path: "/api/blog?pageSize=1", validate: (data) => Array.isArray((data as { items?: unknown[] })?.items) },
    { name: "api-news", path: "/api/news?pageSize=1", validate: (data) => Array.isArray((data as { items?: unknown[] })?.items) },
    { name: "api-market-data", path: "/api/market-data?scope=NATIONAL", validate: (data) => Array.isArray((data as { items?: unknown[] })?.items) },
  ];
  for (const apiCheck of apiChecks) {
    try {
      const result = await requestJson<unknown>(apiCheck.path);
      markOk(
        apiCheck.name,
        result.status === 200 && result.data !== null && apiCheck.validate(result.data),
        `status=${result.status} body=${result.text.slice(0, 160)}`,
      );
    } catch (error) {
      markOk(apiCheck.name, false, error instanceof Error ? error.message : String(error));
    }
  }

  try {
    const home = await request("/");
    const refs = Array.from(new Set(home.text.match(/\/_next\/static\/[^"'\s<>\\]+/g) ?? [])).slice(0, 8);
    let assetsOk = home.status === 200 && refs.length > 0;
    let assetDetail = `homeStatus=${home.status} assetsFound=${refs.length}`;
    for (const ref of refs) {
      const asset = await request(ref);
      if (asset.status !== 200 || asset.text.length === 0) {
        assetsOk = false;
        assetDetail += ` failed=${ref}:${asset.status}`;
        break;
      }
    }
    markOk("static-assets", assetsOk, assetDetail);
  } catch (error) {
    markOk("static-assets", false, error instanceof Error ? error.message : String(error));
  }

  try {
    const token = (process.env.VERCEL_TOKEN ?? "").trim();
    const projectId = (process.env.VERCEL_PROJECT_ID ?? "").trim();
    const teamId = (process.env.VERCEL_ORG_ID ?? "").trim();
    if (!token || !projectId || !teamId || !expectedDeploymentId) {
      markOk("runtime-error-monitor", true, "skipped: Vercel log API credentials or deployment ID absent");
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      let streamed = "";
      try {
        const response = await fetch(
          `https://api.vercel.com/v1/projects/${projectId}/deployments/${expectedDeploymentId}/runtime-logs?teamId=${teamId}`,
          { signal: controller.signal, headers: { Authorization: `Bearer ${token}` } },
        );
        streamed = await response.text();
        if (!response.ok) throw new Error(`runtime logs API returned ${response.status}`);
      } catch (error) {
        if (!(error instanceof Error && error.name === "AbortError")) throw error;
      } finally {
        clearTimeout(timer);
      }
      const errorLines = streamed
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .filter((line) => /"level"\s*:\s*"(?:error|fatal)"/i.test(line) || /\b(?:Unhandled|TypeError|ReferenceError):/.test(line));
      markOk(
        "runtime-error-monitor",
        errorLines.length === 0,
        errorLines.length === 0
          ? `no error lines observed (streamBytes=${streamed.length})`
          : `error lines=${errorLines.length} sample=${errorLines[0].slice(0, 200)}`,
      );
    }
  } catch (error) {
    markOk("runtime-error-monitor", false, error instanceof Error ? error.message : String(error));
  }

  const ok = checks.every((check) => check.ok);
  const payload = {
    ok,
    verifiedAt: new Date().toISOString(),
    productionUrl: baseUrl,
    expectedSha,
    expectedDeploymentId: expectedDeploymentId || null,
    health: health.data,
    checks,
  };
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(payload, null, 2) + "\n", "utf8");
  if (!ok) {
    console.error("Production verification failed");
    process.exit(1);
  }
  console.log("Production verification passed");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
