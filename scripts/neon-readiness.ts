/**
 * [INPUT]: depends on neonReadiness from src/lib/config/neon-readiness
 * [OUTPUT]: writes Neon readiness JSON to stdout
 * [POS]: diagnostic entry point inside scripts; reads configuration without changing data
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { neonReadiness } from "../src/lib/config/neon-readiness";

const result = neonReadiness();
console.log(JSON.stringify(result, null, 2));
