/**
 * [INPUT]: depends on GET/POST /api/admin/data/archive and its archive row contract
 * [OUTPUT]: exports ArchiveManager for /admin/data/archive
 * [POS]: admin-only chat archive screen; lists encrypted R2 archive records and shows verified restore output
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDateTime } from "@/lib/core/format";
import { formatBytes } from "@/lib/media/media-rules";

type ArchiveRow = {
  id: string;
  tenantId: string;
  role: string;
  sessionId: string;
  objectKey: string;
  checksum: string;
  byteLength: number;
  status: string;
  restoredAt: string | null;
  createdAt: string;
};

type RestoredEnvelope = {
  schema?: string;
  ownerType?: string;
  tenantId?: string;
  role?: string;
  sessionId?: string;
  exportedAt?: string;
  messages?: unknown[];
};

export function ArchiveManager() {
  const [rows, setRows] = useState<ArchiveRow[]>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restored, setRestored] = useState<{ archiveId: string; archive: RestoredEnvelope } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const payload = await apiJson<{ archives?: ArchiveRow[] }>("/api/admin/data/archive");
      setRows(payload.archives ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load chat archives"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function restore(row: ArchiveRow) {
    if (!window.confirm(`Restore archive for session ${row.sessionId}? The R2 object will be decrypted and checksum-verified.`)) return;
    setRestoringId(row.id);
    try {
      const payload = await apiJson<{ ok?: boolean; archive?: RestoredEnvelope }>("/api/admin/data/archive", {
        method: "POST",
        body: JSON.stringify({ archiveId: row.id }),
      });
      if (!payload.ok || !payload.archive) throw new Error("Restore failed");
      setRestored({ archiveId: row.id, archive: payload.archive });
      toast.success("Archive restored and checksum verified");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not restore archive"));
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-xl font-semibold">Chat Archives</h1>
        <p className="text-sm text-muted-foreground">
          Encrypted chat archives stored in Cloudflare R2. Restore verifies the checksum before returning content; every restore is audited.
        </p>
      </div>
      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      <div className="overflow-x-auto rounded-lg border">
        <Table className="min-w-[1100px]">
          <TableHeader>
            <TableRow>
              <TableHead>Session</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Object key</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Checksum</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Restored</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-mono text-xs">{row.sessionId}</TableCell>
                <TableCell className="font-mono text-xs">{row.tenantId}</TableCell>
                <TableCell>{row.role}</TableCell>
                <TableCell className="max-w-[240px] truncate font-mono text-xs" title={row.objectKey}>{row.objectKey}</TableCell>
                <TableCell>{formatBytes(row.byteLength)}</TableCell>
                <TableCell className="font-mono text-xs">{row.checksum.slice(0, 12)}…</TableCell>
                <TableCell><Badge variant={row.status === "ACTIVE" ? "default" : "secondary"}>{row.status}</Badge></TableCell>
                <TableCell>{row.restoredAt ? formatDateTime(new Date(row.restoredAt)) : "—"}</TableCell>
                <TableCell>{formatDateTime(new Date(row.createdAt))}</TableCell>
                <TableCell>
                  <Button size="sm" variant="outline" disabled={restoringId !== null || row.status !== "ACTIVE"} onClick={() => void restore(row)}>
                    {restoringId === row.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                    Restore
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="p-6 text-center text-muted-foreground">No archived chats yet.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {restored && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Restored archive {restored.archiveId}</CardTitle>
            <CardDescription>
              {restored.archive.schema ?? "unknown schema"} · owner {restored.archive.ownerType ?? "USER"} {restored.archive.tenantId ?? "—"} · session {restored.archive.sessionId ?? "—"} · role {restored.archive.role ?? "—"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/30 p-3 text-xs">{JSON.stringify(restored.archive, null, 2)}</pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
