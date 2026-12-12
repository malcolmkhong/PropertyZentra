"use client";

import { useMemo, useState } from "react";
import { Search, RotateCcw, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  CATALOG,
  CATALOG_CATEGORIES,
  DEFAULT_MATRIX,
  parseMatrix,
  type CatalogItem,
  type MatrixDecision,
} from "@/lib/ai/permission-catalog";
import { TOOLS } from "@/lib/ai/tools/catalog";
import { cn } from "@/lib/core/utils";

const DECISION_BADGE: Record<MatrixDecision, string> = {
  ALLOWED: "border-emerald-600/40 text-emerald-700",
  APPROVAL: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  FORBIDDEN: "border-destructive/40 text-destructive",
};

const DECISION_LABEL: Record<MatrixDecision, string> = {
  ALLOWED: "Allowed",
  APPROVAL: "Approval required",
  FORBIDDEN: "Not allowed",
};

const DECISION_HELP: Record<MatrixDecision, string> = {
  ALLOWED: "The AI does it immediately when asked.",
  APPROVAL: "The request waits in the Approval Center and runs only after an admin approves it. The result is posted back to the chat.",
  FORBIDDEN: "The AI refuses and explains that this action is not allowed.",
};

const DECISIONS = Object.keys(DECISION_LABEL) as MatrixDecision[];

/** Non-danger items first (catalog order), human-only items last */
function orderItems(items: CatalogItem[]): CatalogItem[] {
  return [...items.filter((item) => !item.danger), ...items.filter((item) => item.danger)];
}

/**
 * Matrix editor for Setting `aiPermissionMatrix` (single JSON row).
 * Compact cards grouped by category; clicking a card opens the detail dialog.
 * Editing updates the underlying value via onChange so the standard settings
 * save flow (audit-logged PUT) persists it.
 */
export function AiPermissionsSection({
  value,
  onChange,
}: {
  value: string; // raw JSON of the matrix
  onChange: (v: string) => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const matrix = useMemo(() => parseMatrix(value), [value]);
  const decisionOf = (item: CatalogItem): MatrixDecision => (item.danger ? "FORBIDDEN" : matrix[item.id] ?? "FORBIDDEN");

  const matchingItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return CATALOG.filter((item) => !query || item.label.toLowerCase().includes(query) || item.domain.toLowerCase().includes(query) || item.id.toLowerCase().includes(query));
  }, [searchQuery]);

  function setDecision(id: string, decision: MatrixDecision) {
    onChange(JSON.stringify({ ...matrix, [id]: decision }));
  }

  function resetDefaults() {
    onChange(JSON.stringify(DEFAULT_MATRIX));
  }

  const decisionCounts = useMemo(() => {
    const tally: Record<MatrixDecision, number> = { ALLOWED: 0, APPROVAL: 0, FORBIDDEN: 0 };
    for (const item of CATALOG) if (!item.danger) tally[matrix[item.id] ?? "FORBIDDEN"]++;
    return tally;
  }, [matrix]);
  const humanOnlyCount = CATALOG.filter((item) => item.danger).length;

  const openItem = openItemId ? CATALOG.find((item) => item.id === openItemId) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        Every AI action is checked against these rules <span className="font-medium text-foreground">on the backend</span> before it runs.
        The AI can read these rules but can never change them. Click an action for details.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={DECISION_BADGE.ALLOWED}>Allowed: {decisionCounts.ALLOWED}</Badge>
        <Badge variant="outline" className={DECISION_BADGE.APPROVAL}>Approval: {decisionCounts.APPROVAL}</Badge>
        <Badge variant="outline" className={DECISION_BADGE.FORBIDDEN}>Not allowed: {decisionCounts.FORBIDDEN}</Badge>
        <Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">Human-only: {humanOnlyCount}</Badge>
        <div className="relative ml-auto max-w-xs flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search actions" className="pl-8" aria-label="Search permission actions" />
        </div>
        <Button variant="outline" size="sm" className="h-9" onClick={resetDefaults}>
          <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
        </Button>
      </div>

      <div className="flex flex-col gap-5">
        {CATALOG_CATEGORIES.map((category) => {
          const items = orderItems(matchingItems.filter((item) => category.domains.includes(item.domain)));
          if (items.length === 0) return null;
          return (
            <div key={category.id}>
              <div className="mb-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-foreground/80">{category.title}</p>
                <p className="text-[11px] text-muted-foreground">{category.description}</p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => {
                  const decision = decisionOf(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setOpenItemId(item.id)}
                      className={cn(
                        "flex min-h-[52px] items-center gap-2 rounded-md border bg-card px-2.5 py-2 text-left transition-colors hover:border-primary/40 hover:bg-muted/40",
                        item.danger && "border-dashed bg-transparent opacity-50 hover:opacity-80",
                      )}
                      aria-label={`${item.label}: ${item.danger ? "human-only" : DECISION_LABEL[decision]}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">{item.domain}</span>
                        <span className={cn("line-clamp-2 text-xs", item.danger ? "text-muted-foreground" : "text-foreground")}>{item.label}</span>
                      </span>
                      {item.danger ? (
                        <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <Badge variant="outline" className={cn("shrink-0 whitespace-nowrap text-[10px]", DECISION_BADGE[decision])}>
                          {decision === "APPROVAL" ? "Approval" : DECISION_LABEL[decision]}
                        </Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {matchingItems.length === 0 && (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">No actions match “{searchQuery}”.</p>
        )}
      </div>

      <PermissionDialog
        item={openItem}
        decision={openItem ? decisionOf(openItem) : "FORBIDDEN"}
        onDecision={(decision) => openItem && setDecision(openItem.id, decision)}
        onClose={() => setOpenItemId(null)}
      />
    </div>
  );
}

function PermissionDialog({
  item,
  decision,
  onDecision,
  onClose,
}: {
  item: CatalogItem | null;
  decision: MatrixDecision;
  onDecision: (decision: MatrixDecision) => void;
  onClose: () => void;
}) {
  const tools = item ? TOOLS.filter((tool) => tool.catalogId === item.id) : [];
  const defaultDecision = item ? DEFAULT_MATRIX[item.id] ?? "FORBIDDEN" : "FORBIDDEN";
  return (
    <Dialog open={item !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto scrollbar-thin">
        {item && (
          <>
            <DialogHeader>
              <DialogTitle className="font-serif">{item.label}</DialogTitle>
              <DialogDescription>
                {item.domain} · <span className="font-mono">{item.id}</span>
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-4 text-sm">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Who can ask for it</p>
                <div className="flex flex-wrap gap-1.5">
                  {item.roles.map((role) => (
                    <Badge key={role} variant="outline" className="font-mono text-[10px] text-muted-foreground">{role}</Badge>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">Agents and users only reach their own records; admins reach everything.</p>
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What the AI does</p>
                {item.danger ? (
                  <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                    Human-only. This action is destructive or affects the system itself, so the AI has no tool for it and always refuses.
                    Do it yourself from the admin pages.
                  </p>
                ) : tools.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {tools.map((tool) => (
                      <li key={tool.name} className="rounded-md border bg-muted/30 px-3 py-2">
                        <p className="text-xs font-medium">{tool.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{tool.description}</p>
                        <p className="mt-1 font-mono text-[10px] text-muted-foreground">Inputs: {tool.argsHint}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">No AI tool is connected to this action yet.</p>
                )}
              </div>

              {!item.danger && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Permission</p>
                  <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={`Permission for ${item.label}`}>
                    {DECISIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={decision === option}
                        onClick={() => onDecision(option)}
                        className={cn(
                          "rounded-md border px-3 py-2 text-left transition-colors",
                          decision === option ? cn("ring-1 ring-primary/40", DECISION_BADGE[option]) : "hover:bg-muted/40",
                        )}
                      >
                        <span className="flex items-center gap-2 text-xs font-medium">
                          {DECISION_LABEL[option]}
                          {defaultDecision === option && <span className="text-[10px] font-normal text-muted-foreground">(default)</span>}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">{DECISION_HELP[option]}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">Changes apply after you press “Save changes” at the bottom of this section.</p>
                </div>
              )}
            </div>

            <DialogFooter>
              {!item.danger && decision !== defaultDecision && (
                <Button variant="outline" size="sm" onClick={() => onDecision(defaultDecision)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Use default
                </Button>
              )}
              <Button size="sm" onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
