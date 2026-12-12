"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, labelize } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusTabs } from "@/components/shared/status-tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Heart, Inbox, CalendarClock, MessageSquarePlus, MoreHorizontal, ShieldBan, ShieldCheck, UserCog } from "lucide-react";
import { DailyBonusDialog } from "./daily-bonus-dialog";

type UserRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  status: string;
  agentStatus: string;
  createdAt: Date | string;
  _count: { savedProperties: number; inquiries: number; appointmentsAsGuest: number };
};

export function UsersManager({
  users,
  counts,
}: {
  users: UserRow[];
  counts: { total: number; suspended: number; agentsPending: number };
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<UserRow | null>(null);
  const [roleTarget, setRoleTarget] = useState<UserRow | null>(null);
  const [newRole, setNewRole] = useState("USER");
  /** the member whose extra daily AI messages are being edited (members only, G11) */
  const [bonusTarget, setBonusTarget] = useState<UserRow | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => {
    return users.filter((user) => {
      if (statusFilter !== "ALL" && user.status !== statusFilter) return false;
      if (search && !`${user.name} ${user.email}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [users, search, statusFilter]);

  async function updateUser(user: UserRow, payload: Record<string, unknown>, successMessage: string) {
    setBusyId(user.id);
    try {
      await apiJson(`/api/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify(payload) }, "Action failed.");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Action failed."));
      return;
    } finally {
      setBusyId(null);
    }
    toast.success(successMessage);
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-semibold tracking-tight">Users</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {counts.total} registered users · {counts.suspended} suspended ·{" "}
            <a href="/admin/agents" className="font-medium text-bronze-dark hover:underline">
              {counts.agentsPending} pending agent applications
            </a>
          </p>
        </div>
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or email…" className="max-w-xs" aria-label="Search users" />
      </div>

      <StatusTabs
        tabs={["ALL", "ACTIVE", "SUSPENDED"]}
        active={statusFilter}
        onSelect={setStatusFilter}
        ariaLabel="Filter users by status"
      />

      <div className="overflow-hidden rounded-lg border bg-card">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-medium">No users found</p>
            <p className="mt-1 text-sm text-muted-foreground">Try a different search or filter.</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead className="hidden md:table-cell">Activity</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Joined</TableHead>
                <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={busyId ? "opacity-60" : undefined}>
              {filtered.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <p className="text-sm font-medium">{user.name}</p>
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                    {user.phone && <p className="text-xs text-muted-foreground">{user.phone}</p>}
                    {user.agentStatus === "PENDING" && (
                      <Badge variant="outline" className="mt-1 text-[10px] border-bronze-light bg-bronze-100 text-bronze-dark">
                        agent application pending
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Heart className="h-3.5 w-3.5" /> {user._count.savedProperties}
                    </span>
                    <span className="ml-3 inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Inbox className="h-3.5 w-3.5" /> {user._count.inquiries}
                    </span>
                    <span className="ml-3 inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <CalendarClock className="h-3.5 w-3.5" /> {user._count.appointmentsAsGuest}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${user.status === "SUSPENDED" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
                    >
                      {labelize(user.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground sm:table-cell">
                    {formatDate(user.createdAt)}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${user.name}`} disabled={busyId === user.id}>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuLabel>Account actions</DropdownMenuLabel>
                        {user.status === "ACTIVE" ? (
                          <DropdownMenuItem
                            onClick={() => setSuspendTarget(user)}
                            className="text-destructive focus:text-destructive"
                          >
                            <ShieldBan className="mr-2 h-4 w-4" /> Suspend account
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => updateUser(user, { action: "unsuspend" }, "Account reinstated")}>
                            <ShieldCheck className="mr-2 h-4 w-4" /> Reinstate account
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => {
                            setRoleTarget(user);
                            setNewRole(user.role);
                          }}
                        >
                          <UserCog className="mr-2 h-4 w-4" /> Change role
                        </DropdownMenuItem>
                        {/* agents and admins are never limited: no extra messages for them */}
                        {user.role === "USER" && (
                          <DropdownMenuItem onClick={() => setBonusTarget(user)}>
                            <MessageSquarePlus className="mr-2 h-4 w-4" /> Extra daily AI messages…
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <DailyBonusDialog member={bonusTarget} onOpenChange={(open) => !open && setBonusTarget(null)} />

      {/* suspend confirm */}
      <ConfirmDialog
        open={suspendTarget != null}
        onOpenChange={(open) => !open && setSuspendTarget(null)}
        title="Suspend this account?"
        description={suspendTarget ? `${suspendTarget.name} (${suspendTarget.email}) will be signed out and unable to sign in until reinstated. Their saved items and enquiry history are preserved.` : ""}
        confirmLabel="Suspend"
        onConfirm={() => {
          const target = suspendTarget;
          setSuspendTarget(null);
          if (target) void updateUser(target, { action: "suspend" }, "Account suspended");
        }}
      />

      {/* role change dialog */}
      <ConfirmDialog
        open={roleTarget != null}
        onOpenChange={(open) => !open && setRoleTarget(null)}
        title="Change account role"
        description={roleTarget ? `Set the platform role for ${roleTarget.name} (${roleTarget.email}). Role changes grant or revoke entire portals.` : ""}
        confirmLabel="Apply"
        destructive={false}
        onConfirm={() => {
          const target = roleTarget;
          setRoleTarget(null);
          if (target && newRole !== target.role) {
            void updateUser(target, { action: "set-role", role: newRole }, `Role set to ${newRole}`);
          }
        }}
      >
        <Select value={newRole} onValueChange={setNewRole}>
          <SelectTrigger aria-label="New role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="USER">User — buyer / renter portal</SelectItem>
            <SelectItem value="AGENT">Agent — listing &amp; lead management</SelectItem>
            <SelectItem value="ADMIN">Admin — full platform control</SelectItem>
          </SelectContent>
        </Select>
      </ConfirmDialog>
    </div>
  );
}
