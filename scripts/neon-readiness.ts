import { neonReadiness } from "../src/lib/config/neon-readiness";

const result = neonReadiness();
console.log(JSON.stringify(result, null, 2));
