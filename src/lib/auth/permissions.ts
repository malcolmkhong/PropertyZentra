/**
 * RumahIQ — central Role-Based Access Control.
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

/** Central check — use this for coarse permission tests. */
export function can(role: Role, permission: Permission): boolean {
  return (MATRIX[role] ?? []).includes(permission);
}

export function hasAny(role: Role, permissions: readonly Permission[]): boolean {
  return permissions.some((p) => can(role, p));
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
