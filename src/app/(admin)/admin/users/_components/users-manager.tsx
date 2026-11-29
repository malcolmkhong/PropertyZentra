"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, labelize } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Heart, Inbox, CalendarClock, MoreHorizontal, ShieldBan, ShieldCheck, UserCog } from "lucide-react";

type Row = {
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
  users: Row[];
  counts: { total: number; suspended: number; agentsPending: number };
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<Row | null>(null);
  const [roleTarget, setRoleTarget] = useState<Row | null>(null);
  const [newRole, setNewRole] = useState("USER");
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => {
    return users.filter((u) => {
      if (statusFilter !== "ALL" && u.status !== statusFilter) return false;
      if (q) {
        const needle = q.toLowerCase();
        if (!`${u.name} ${u.email}`.toLowerCase().includes(needle)) return false;
      }
      return true;
    });
  }, [users, q, statusFilter]);

  async function action(user: Row, payload: Record<string, unknown>, successMsg: string) {
    setBusyId(user.id);
    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    setBusyId(null);
    if (!res.ok) {
      toast.error(data?.error || "Action failed.");
      return;
    }
    toast.success(successMsg);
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
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email…" className="max-w-xs" aria-label="Search users" />
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter users by status">
        {["ALL", "ACTIVE", "SUSPENDED"].map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={statusFilter === t}
            onClick={() => setStatusFilter(t)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              statusFilter === t ? "border-charcoal bg-charcoal text-white" : "border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            {t === "ALL" ? "All" : labelize(t)}
          </button>
        ))}
      </div>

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
              {filtered.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <p className="text-sm font-medium">{u.name}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                    {u.phone && <p className="text-xs text-muted-foreground">{u.phone}</p>}
                    {u.agentStatus === "PENDING" && (
                      <Badge variant="outline" className="mt-1 text-[10px] border-bronze-light bg-bronze-100 text-bronze-dark">
                        agent application pending
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Heart className="h-3.5 w-3.5" /> {u._count.savedProperties}
                    </span>
                    <span className="ml-3 inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Inbox className="h-3.5 w-3.5" /> {u._count.inquiries}
                    </span>
                    <span className="ml-3 inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <CalendarClock className="h-3.5 w-3.5" /> {u._count.appointmentsAsGuest}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${u.status === "SUSPENDED" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
                    >
                      {labelize(u.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground sm:table-cell">
                    {formatDate(u.createdAt)}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${u.name}`} disabled={busyId === u.id}>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuLabel>Account actions</DropdownMenuLabel>
                        {u.status === "ACTIVE" ? (
                          <DropdownMenuItem
                            onClick={() => setSuspendTarget(u)}
                            className="text-destructive focus:text-destructive"
                          >
                            <ShieldBan className="mr-2 h-4 w-4" /> Suspend account
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => action(u, { action: "unsuspend" }, "Account reinstated")}>
                            <ShieldCheck className="mr-2 h-4 w-4" /> Reinstate account
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => {
                            setRoleTarget(u);
                            setNewRole(u.role);
                          }}
                        >
                          <UserCog className="mr-2 h-4 w-4" /> Change role
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* suspend confirm */}
      <AlertDialog open={suspendTarget != null} onOpenChange={(open) => !open && setSuspendTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspend this account?</AlertDialogTitle>
            <AlertDialogDescription>
              {suspendTarget ? `${suspendTarget.name} (${suspendTarget.email}) will be signed out and unable to sign in until reinstated. Their saved items and enquiry history are preserved.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = suspendTarget;
                setSuspendTarget(null);
                if (target) void action(target, { action: "suspend" }, "Account suspended");
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Suspend
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* role change dialog */}
      <AlertDialog open={roleTarget != null} onOpenChange={(open) => !open && setRoleTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change account role</AlertDialogTitle>
            <AlertDialogDescription>
              {roleTarget ? `Set the platform role for ${roleTarget.name} (${roleTarget.email}). Role changes grant or revoke entire portals.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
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
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = roleTarget;
                setRoleTarget(null);
                if (target && newRole !== target.role) {
                  void action(target, { action: "set-role", role: newRole }, `Role set to ${newRole}`);
                }
              }}
            >
              Apply
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
