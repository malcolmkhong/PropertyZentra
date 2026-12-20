/**
 * [INPUT]: reads optional .env.local and .env files from the repository root
 * [OUTPUT]: loads absent runtime variables into process.env for Playwright config and workers without printing values
 * [POS]: test support for browser E2E runs started outside Next.js; process environment always wins
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function loadEnvFiles(): void {
  for (const file of [".env.local", ".env"]) {
    const path = join(process.cwd(), file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) continue;
      const key = match[1];
      if (process.env[key] !== undefined) continue;
      process.env[key] = match[2].trim().replace(/^["']|["']$/g, "");
    }
  }
}
