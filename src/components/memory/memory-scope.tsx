"use client";

/**
 * [INPUT]: depends on cn utility; consumes account memory API records and server-returned scope namespaces
 * [OUTPUT]: exports Memory, MemoryScopeOption, displayValue(), scopeLabel() and MemoryScopeTabs
 * [POS]: shared scope labels and tab strip for account and agent memory screens; namespaces come from the API, never invented client-side
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { cn } from "@/lib/core/utils";

export type Memory = {
  id: string;
  key: string;
  value: string;
  category: string;
  sourceType: string;
  confidence: number;
  status: string;
  namespace: string;
  expiresAt: string | null;
  updatedAt: string;
};

export type MemoryScopeOption = { namespace: string; scopeType: string };

const SCOPE_LABELS: Record<string, string> = {
  MEMBER_HOME_SEARCH: "Home search",
  INVESTOR_PORTFOLIO: "Investor portfolio",
  AGENT_WORK: "Agent private",
  AGENCY_WORK: "Agency shared",
  ADMIN_PERSONAL: "Admin personal",
};

export function scopeLabel(namespace: string): string {
  return SCOPE_LABELS[namespace] ?? namespace.replaceAll("_", " ").toLowerCase();
}

export function displayValue(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "string" ? parsed : JSON.stringify(parsed);
  } catch {
    return raw;
  }
}

export function MemoryScopeTabs({ scopes, selected, onSelect }: {
  scopes: readonly MemoryScopeOption[];
  selected: string;
  onSelect: (namespace: string) => void;
}) {
  return (
    <div role="tablist" aria-label="Memory scopes" className="flex flex-wrap gap-1 rounded-lg border bg-muted/30 p-1">
      {scopes.map((scope) => {
        const active = scope.namespace === selected;
        return (
          <button
            key={scope.namespace}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(scope.namespace)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {scopeLabel(scope.namespace)}
          </button>
        );
      })}
    </div>
  );
}
