/**
 * [INPUT]: depends on Node filesystem APIs and the tests directory
 * [OUTPUT]: prints every test file outside tests/workflow, one path per line
 * [POS]: CI test selector; keeps environment-dependent workflow suites out of shared CI
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function list(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    const normalized = path.replaceAll("\\", "/");
    if (statSync(path).isDirectory()) return normalized === "tests/workflow" ? [] : list(path);
    return /\.test\.tsx?$/.test(name) ? [normalized] : [];
  });
}

for (const path of list("tests").sort()) console.log(path);
