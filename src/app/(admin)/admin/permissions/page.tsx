import type { Metadata } from "next";
import { Check, Minus, ShieldCheck } from "lucide-react";
import {
  PERMISSIONS,
  ROLES,
  ROLE_LABEL,
  ROLE_PERMISSION_MATRIX,
  type Permission,
  type Role,
} from "@/lib/auth/permissions";

export const metadata: Metadata = {
  title: "Role Permissions",
  description: "Read-only view of the central RBAC matrix enforced by the backend API layer.",
};

const PERMISSION_PURPOSE: Record<Permission, string> = {
  "property:read:public": "Browse listings, areas and the agents directory",
  "inquiry:create": "Submit an enquiry / complaint about a listing",
  "appointment:create": "Request a property viewing",
  "profile:read:own": "View own profile",
  "profile:update:own": "Edit own profile & notification preferences",
  "saved:manage:own": "Saved properties, searches and price alerts",
  "enquiry:read:own": "See enquiries the account submitted",
  "enquiry:reply:own": "Reply on own enquiry threads",
  "appointment:read:own": "See viewing requests the account submitted",
  "appointment:cancel:own": "Cancel own viewing requests",
  "notification:read:own": "Read own in-portal notifications",
  "notification:update:own": "Mark own notifications read",
  "agent:apply": "Apply for an agent account (USER entry point)",
  "listing:create:own": "Create listings (enters moderation queue)",
  "listing:read:own": "See own listings",
  "listing:update:own": "Edit own listing content / availability",
  "listing:delete:own": "Delete own listings (restricted states)",
  "listing:upload:own": "Upload photos to own listings",
  "enquiry:read:assigned": "See enquiries directed to this agent",
  "enquiry:manage:assigned": "Advance the status of own inbox items",
  "enquiry:reply:assigned": "Reply to customers on own inbox",
  "appointment:read:assigned": "See viewings booked for this agent",
  "appointment:manage:assigned": "Confirm / decline / complete own viewings",
  "stats:read:own": "See own listing performance statistics",
  "user:manage": "List users, suspend, reinstate, change roles",
  "agent:review": "Approve / reject / suspend agent applications",
  "listing:moderate": "Approve / reject / remove any listing",
  "listing:manage": "Create / edit / delete any listing",
  "enquiry:read:all": "See every enquiry on the platform",
  "enquiry:manage:all": "Override any enquiry status",
  "enquiry:reply:all": "Reply on any enquiry thread",
  "appointment:read:all": "See every viewing on the platform",
  "content:manage": "Blog, news, areas, projects, transactions, market data",
  "ai:manage": "AI agents, research sources, workflows, approvals",
  "settings:manage": "Platform settings (branding, maps, integrations)",
  "logs:read": "System logs, audit trail and security events",
  "analytics:read": "Platform-wide dashboards and reports",
};

/** Scope chip for a permission from the roles it is granted to. */
function scopeBadge(roles: Role[]): { label: string; className: string } {
  if (roles.length === ROLES.length) return { label: "Shared", className: "border-transparent bg-muted text-muted-foreground" };
  if (roles.includes("AGENT") && roles.length === 2) return { label: "Agent portal", className: "border-transparent bg-charcoal text-white" };
  if (roles.length === 1 && roles[0] === "ADMIN") return { label: "Admin only", className: "border-transparent bg-bronze text-white" };
  if (roles.length === 1 && roles[0] === "USER") return { label: "User entry", className: "border-transparent bg-muted text-foreground" };
  return { label: roles.join(" + "), className: "border-transparent bg-muted text-muted-foreground" };
}

export default function AdminPermissionsPage() {
  const rows = PERMISSIONS.map((permission) => ({
    permission,
    purpose: PERMISSION_PURPOSE[permission],
    grantedRoles: ROLES.filter((role) => ROLE_PERMISSION_MATRIX[role].includes(permission)),
  }));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight">Role &amp; Permission Matrix</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">
          Read-only view of <span className="font-mono text-xs">src/lib/auth/permissions.ts</span> — the single
          source of truth. Every cell below is enforced on the <strong>backend API layer</strong> (route
          guards + ownership checks); hiding UI controls is convenience, never the security boundary.
          Admins hold every permission by definition.
        </p>
      </div>

      {/* role summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {ROLES.map((role) => (
          <div key={role} className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{ROLE_LABEL[role]}</p>
              <ShieldCheck className="h-4 w-4 text-bronze" aria-hidden="true" />
            </div>
            <p className="mt-2 font-serif text-2xl font-semibold">
              {ROLE_PERMISSION_MATRIX[role].length}
              <span className="ml-1 text-sm font-normal text-muted-foreground">/ {PERMISSIONS.length} permissions</span>
            </p>
            <p className="mt-1 text-[11px] leading-tight text-muted-foreground">
              {role === "USER" && "Property seekers — public browsing + own records"}
              {role === "AGENT" && "Approved agents — user caps + own-listing business tools"}
              {role === "ADMIN" && "Platform administrators — full management access"}
            </p>
          </div>
        ))}
      </div>

      {/* matrix table */}
      <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left">
              <th className="px-4 py-3 font-medium">Permission</th>
              <th className="px-4 py-3 font-medium">Scope</th>
              {ROLES.map((role) => (
                <th key={role} className="px-3 py-3 text-center font-medium">{ROLE_LABEL[role]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ permission, purpose, grantedRoles }) => {
              const scope = scopeBadge(grantedRoles);
              return (
                <tr key={permission} className="border-b last:border-b-0 hover:bg-muted/30">
                  <td className="px-4 py-2.5">
                    <p className="font-mono text-xs text-foreground">{permission}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{purpose}</p>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide border ${scope.className}`}>
                      {scope.label}
                    </span>
                  </td>
                  {ROLES.map((role) => {
                    const allowed = grantedRoles.includes(role);
                    return (
                      <td key={role} className="px-3 py-2.5 text-center">
                        {allowed ? (
                          <Check className="mx-auto h-4 w-4 text-emerald-700" aria-label={`${role} granted`} />
                        ) : (
                          <Minus className="mx-auto h-4 w-4 text-muted-foreground/40" aria-label={`${role} denied`} />
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">
        To change this matrix, edit <span className="font-mono">src/lib/auth/permissions.ts</span> — guards,
        ownership rules and this viewer update together. There is deliberately no runtime editor: the
        matrix is code-reviewed like any other security control.
      </p>
    </div>
  );
}
