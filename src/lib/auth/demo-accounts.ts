/**
 * [INPUT]: none
 * [OUTPUT]: exports the demo credentials shown on /login as DEMO_ACCOUNTS
 * [POS]: single source of truth for visible demo credentials shared by the login form, seed and demo-account sync script
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type DemoAccountRole = "ADMIN" | "AGENT" | "USER";

export type DemoAccountCredential = {
  role: DemoAccountRole;
  email: string;
  password: string;
};

/** Demo credentials stay visible on /login until the owner explicitly says "remove demo". */
export const DEMO_ACCOUNTS = [
  { role: "ADMIN", email: "admin@propertyzentra.my", password: "Admin123!" },
  { role: "AGENT", email: "sarah.lim@propertyzentra.my", password: "Agent123!" },
  { role: "USER", email: "user@propertyzentra.my", password: "User123!" },
] as const satisfies readonly DemoAccountCredential[];
