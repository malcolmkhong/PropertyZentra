/**
 * PropertyZentra — central Role-Based Access Control.
 *
 * The matrix below is the single source of truth for which portal functions
 * each role may perform. It is enforced on the BACKEND (API route guards and
 * server components) — hiding UI controls in the frontend is a convenience,
 * never the security boundary.
 *
 * Roles:
 *   USER  — property buyers / renters browsing the platform.
 *   AGENT — approved property agents managing their own listings & inbox.
 *   ADMIN — platform administrators (full management access).
 */

export const ROLES = ["USER", "AGENT", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

/** Every permission enforced by the backend. Keep this list exhaustive. */
export const PERMISSIONS = [
  // ---- shared / public ----
  "property:read:public", // browse listings, areas, agents directory
  "inquiry:create", // submit enquiry / complaint (public form, optional session)
  "appointment:create", // request a property viewing
  "profile:read:own",
  "profile:update:own",
  "saved:manage:own", // saved properties / areas / searches / price alerts
  "enquiry:read:own", // enquiries the user submitted
  "enquiry:reply:own", // reply to own enquiry thread
  "appointment:read:own", // viewing requests the user submitted
  "appointment:cancel:own", // cancel own viewing request
  "notification:read:own",
  "notification:update:own",

  // ---- agent portal ----
  "agent:apply", // submit agent application (USER only)
  "listing:create:own", // create listings (enter moderation queue)
  "listing:read:own",
  "listing:update:own", // edit own listing content / availability
  "listing:delete:own", // delete own listing (restricted states)
  "listing:upload:own", // upload listing photos
  "enquiry:read:assigned", // enquiries directed to this agent
  "enquiry:manage:assigned", // status transitions on own inbox
  "enquiry:reply:assigned", // reply to customers on own inbox
  "appointment:read:assigned",
  "appointment:manage:assigned", // schedule / decline / complete viewings
  "stats:read:own", // own listing performance

  // ---- admin portal ----
  "user:manage", // list users, suspend, change roles
  "agent:review", // approve / reject / suspend agents
  "listing:moderate", // approve / reject / remove any listing
  "listing:manage", // create / edit / delete any listing
  "enquiry:read:all",
  "enquiry:manage:all",
  "enquiry:reply:all",
  "appointment:read:all",
  "content:manage", // blog, news, areas, projects, transactions, market data
  "ai:manage", // AI agents, sources, workflows, approvals
  "settings:manage", // platform settings
  "logs:read", // system + audit logs
  "analytics:read", // platform-wide dashboards
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const MATRIX: Record<Role, readonly Permission[]> = {
  USER: [
    "property:read:public",
    "inquiry:create",
    "appointment:create",
    "profile:read:own",
    "profile:update:own",
    "saved:manage:own",
    "enquiry:read:own",
    "enquiry:reply:own",
    "appointment:read:own",
    "appointment:cancel:own",
    "notification:read:own",
    "notification:update:own",
    "agent:apply",
  ],
  AGENT: [
    // agents keep every user capability for their own personal account
    "property:read:public",
    "inquiry:create",
    "appointment:create",
    "profile:read:own",
    "profile:update:own",
    "saved:manage:own",
    "enquiry:read:own",
    "enquiry:reply:own",
    "appointment:read:own",
    "appointment:cancel:own",
    "notification:read:own",
    "notification:update:own",
    // portal capabilities
    "listing:create:own",
    "listing:read:own",
    "listing:update:own",
    "listing:delete:own",
    "listing:upload:own",
    "enquiry:read:assigned",
    "enquiry:manage:assigned",
    "enquiry:reply:assigned",
    "appointment:read:assigned",
    "appointment:manage:assigned",
    "stats:read:own",
  ],
  ADMIN: PERMISSIONS, // admins hold every permission
};

/** Read-only view of the matrix for the Admin permission viewer (/admin/permissions). */
export const ROLE_PERMISSION_MATRIX = MATRIX;

/** True when the LPEPH verification snapshot is VERIFIED and not expired. */
export function isLicenseVerificationActive(
  user: { licenseVerificationStatus?: string | null; licenseVerificationExpiresAt?: Date | string | null },
  now = new Date(),
): boolean {
  if (user.licenseVerificationStatus !== "VERIFIED") return false;
  const expires = user.licenseVerificationExpiresAt;
  if (!expires) return false;
  return new Date(expires).getTime() > now.getTime();
}

/** Central check — use this for coarse permission tests. */
export function can(role: Role, permission: Permission): boolean {
  return (MATRIX[role] ?? []).includes(permission);
}

/** Which portal root each role lands on. */
export const PORTAL_HOME: Record<Role, string> = {
  USER: "/account",
  AGENT: "/agent",
  ADMIN: "/admin",
};

/** Label used across the three portal shells. */
export const ROLE_LABEL: Record<Role, string> = {
  USER: "User Portal",
  AGENT: "Agent Portal",
  ADMIN: "Admin Console",
};

/**
 * The three login methods offered on the sign-in screen and in the site
 * header. `roles` lists which account roles may pass through each method —
 * it mirrors the backend route guards exactly:
 *   /account → USER + AGENT,  /agent → APPROVED AGENT,  /admin → ADMIN.
 */
export const LOGIN_METHODS = [
  {
    key: "user",
    label: "User Login",
    portal: "User Portal",
    description: "Browse, save and track properties",
    roles: ["USER", "AGENT"],
  },
  {
    key: "agent",
    label: "Agent Login",
    portal: "Agent Portal",
    description: "Manage listings, enquiries and viewings",
    roles: ["AGENT"],
  },
  {
    key: "admin",
    label: "Admin Login",
    portal: "Admin Console",
    description: "Platform administration console",
    roles: ["ADMIN"],
  },
] as const;

export type LoginMethodKey = (typeof LOGIN_METHODS)[number]["key"];

/** `/login?error=` codes set by Better Auth session guards and OAuth callbacks. */
export const LOGIN_ERROR_CODES = {
  googleUnverified: "GoogleEmailUnverified",
  suspended: "AccountSuspended",
} as const;

export function isLoginMethodKey(key: string | null | undefined): key is LoginMethodKey {
  return LOGIN_METHODS.some((m) => m.key === key);
}

/** Only same-site paths may be used as post-login destinations (no open redirects). */
export function safeCallbackPath(url: string | null | undefined): string {
  return url && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\") ? url : "";
}

/** The portal role each login method signs into (its home is PORTAL_HOME[role]). */
const METHOD_ROLE: Record<LoginMethodKey, Role> = { user: "USER", agent: "AGENT", admin: "ADMIN" };

/** The login method an account of `role` belongs to. */
export const roleToLoginMethod = (role: Role): LoginMethodKey =>
  role === "ADMIN" ? "admin" : role === "AGENT" ? "agent" : "user";

/**
 * Where a successful sign-in through `methodKey` lands. When the chosen login
 * method does not admit the account's role, the account enters through its
 * own portal instead (`switched`, so the UI can say so). Shared by the
 * email/password form and the Google sign-in continuation route.
 */
export function resolveLoginLanding(
  methodKey: LoginMethodKey,
  role: Role,
  callbackUrl?: string | null
): { href: string; switched: boolean; method: LoginMethodKey } {
  const method = LOGIN_METHODS.find((m) => m.key === methodKey) ?? LOGIN_METHODS[0];
  const callback = safeCallbackPath(callbackUrl);
  if ((method.roles as readonly string[]).includes(role)) {
    return { href: callback || PORTAL_HOME[METHOD_ROLE[method.key]], switched: false, method: method.key };
  }
  return { href: callback || PORTAL_HOME[role], switched: true, method: roleToLoginMethod(role) };
}
