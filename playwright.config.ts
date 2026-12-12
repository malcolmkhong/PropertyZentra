import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.MAP_TEST_BASE_URL ?? "http://127.0.0.1:3001";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.pw.ts",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    channel: "msedge",
    headless: true,
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    {
      name: "map-edge",
      use: { ...devices["Desktop Edge"] },
    },
  ],
  webServer: {
    command: "bun .next/standalone/server.js",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      DATABASE_URL: process.env.MAP_TEST_DATABASE_URL ?? "file:A:/rq-chat-test/chat-test.db",
      PORT: "3001",
      HOSTNAME: "127.0.0.1",
      NEXTAUTH_URL: baseURL,
    },
  },
});
