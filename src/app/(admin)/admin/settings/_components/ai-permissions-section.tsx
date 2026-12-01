"use client";

import { useMemo, useState } from "react";
import { ShieldCheck, Search, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { CATALOG, CATALOG_DOMAINS, DEFAULT_MATRIX, parseMatrix, type MatrixDecision } from "@/lib/ai/permission-catalog";
import { cn } from "@/lib/utils";

const DECISION_STYLE: Record<MatrixDecision, string> = {
  ALLOWED: "border-emerald-600/40 text-emerald-700",
  APPROVAL: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  FORBIDDEN: "border-destructive/40 text-destructive",
};

const DECISION_LABEL: Record<MatrixDecision, string> = {
  ALLOWED: "Allowed",
  APPROVAL: "Approval required",
  FORBIDDEN: "Not allowed",
};

/**
 * Matrix editor for Setting `aiPermissionMatrix` (single JSON row).
 * Editing updates the underlying value via setValue so the standard
 * settings save flow (audit-logged PUT) persists it.
 */
export function AiPermissionsSection({
  value,
  onChange,
}: {
  value: string; // raw JSON of the matrix
  onChange: (v: string) => void;
}) {
  const [q, setQ] = useState("");
  const matrix = useMemo(() => parseMatrix(value), [value]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return CATALOG.filter((c) => !query || c.label.toLowerCase().includes(query) || c.domain.toLowerCase().includes(query) || c.id.toLowerCase().includes(query));
  }, [q]);

  function setDecision(id: string, decision: MatrixDecision) {
    const next = { ...matrix, [id]: decision };
    onChange(JSON.stringify(next));
  }

  function resetDefaults() {
    onChange(JSON.stringify(DEFAULT_MATRIX));
  }

  const counts = useMemo(() => {
    const c: Record<MatrixDecision, number> = { ALLOWED: 0, APPROVAL: 0, FORBIDDEN: 0 };
    for (const item of CATALOG) c[matrix[item.id] ?? "FORBIDDEN"]++;
    return c;
  }, [matrix]);

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border bg-muted/40 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground">How this works.</span> Every AI action (chat tools, copilots, any future AI path) is checked
        against this matrix <span className="font-medium text-foreground">on the backend before execution</span> — the chat UI never decides permissions.
        <span className="text-emerald-700"> Allowed</span> runs immediately. <span className="text-bronze-dark">Approval required</span> queues in the
        Approval Center and executes only after you approve. <span className="text-destructive">Not allowed</span> is refused with an explanation.
        Role reachability (who can invoke what) is fixed by the product access rules and shown next to each action.
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={cn("border-emerald-600/40 text-emerald-700")}>Allowed: {counts.ALLOWED}</Badge>
        <Badge variant="outline" className={cn("border-bronze-100 bg-bronze-50 text-bronze-dark")}>Approval: {counts.APPROVAL}</Badge>
        <Badge variant="outline" className={cn("border-destructive/40 text-destructive")}>Not allowed: {counts.FORBIDDEN}</Badge>
        <div className="relative ml-auto max-w-xs flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search actions" className="pl-8" aria-label="Search permission actions" />
        </div>
        <Button variant="outline" size="sm" className="h-9" onClick={resetDefaults}>
          <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
        </Button>
      </div>

      <div className="flex flex-col gap-3">
        {CATALOG_DOMAINS.map((domain) => {
          const rows = filtered.filter((c) => c.domain === domain);
          if (rows.length === 0) return null;
          return (
            <div key={domain} className="overflow-hidden rounded-lg border">
              <p className="border-b bg-muted/50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{domain}</p>
              <div className="divide-y">
                {rows.map((item) => {
                  const decision = matrix[item.id] ?? "FORBIDDEN";
                  return (
                    <div key={item.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                      <span className="w-8 shrink-0 font-mono text-[11px] text-muted-foreground">{item.id}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{item.label}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {item.roles.map((r) => (
                            <Badge key={r} variant="outline" className="font-mono text-[10px] text-muted-foreground">{r}</Badge>
                          ))}
                          {!item.executor && (
                            <Badge variant="outline" className="border-transparent bg-muted text-[10px] text-muted-foreground">human-only action</Badge>
                          )}
                        </div>
                      </div>
                      <Select value={decision} onValueChange={(v) => setDecision(item.id, v as MatrixDecision)}>
                        <SelectTrigger className={cn("h-9 w-44", DECISION_STYLE[decision])} aria-label={`Decision for ${item.label}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.keys(DECISION_LABEL) as MatrixDecision[]).map((d) => (
                            <SelectItem key={d} value={d}>{DECISION_LABEL[d]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">No actions match “{q}”.</p>
        )}
      </div>
    </div>
  );
}
