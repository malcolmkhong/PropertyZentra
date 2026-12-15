/**
 * Deployment integration checks against one real local app server and database connection.
 * Covers the new health/version endpoint and auth smoke endpoints used by production verification.
 */
import { describe, expect, test } from "bun:test";
import { appOrigin } from "../../support/app-client";

describe("production verification endpoints", () => {
  test("GET /api/health reports healthy app, database, and version fields", async () => {
    const response = await fetch(`${appOrigin()}/api/health`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok?: boolean;
      checks?: { database?: string };
      timestamp?: string;
      deploymentId?: string | null;
      commitSha?: string | null;
    };
    expect(body.ok).toBe(true);
    expect(body.checks?.database).toBe("ok");
    expect(typeof body.timestamp).toBe("string");
    expect(Number.isNaN(Date.parse(body.timestamp ?? ""))).toBe(false);
    expect(body.commitSha === null || typeof body.commitSha === "string").toBe(true);
    expect(body.deploymentId === null || typeof body.deploymentId === "string").toBe(true);
  });

  test("auth health and signed-out session endpoints match release verification", async () => {
    const health = await fetch(`${appOrigin()}/api/auth/ok`);
    expect(health.status).toBe(200);
    expect((await health.json()) as { ok?: boolean }).toEqual({ ok: true });

    const session = await fetch(`${appOrigin()}/api/auth/get-session`);
    expect(session.status).toBe(200);
    expect((await session.text()).trim()).toBe("null");
  });
});
