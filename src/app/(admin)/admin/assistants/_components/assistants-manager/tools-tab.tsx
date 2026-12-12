"use client";

/**
 * Editor tab "Tools": switch the assistant's tools on or off. Only tools its role can reach are
 * listed (DESIGN B2). Whether an action runs at once or needs approval comes from the permission
 * matrix in Settings → AI permissions and is only shown here.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ToolbarSearch } from "@/components/admin/toolbar-search";
import { CATALOG_CATEGORIES, catalogItem, type MatrixDecision } from "@/lib/ai/permission-catalog";
import type { AdminAssistantTool, AssistantFieldError } from "@/lib/ai/assistants/types";
import { AI_PERMISSIONS_SETTINGS_HREF, fieldError, type AssistantDraft } from "./assistants-types";
import { FieldMessage } from "./field-message";

const DECISION_BADGE: Record<MatrixDecision, { label: string; className: string }> = {
  ALLOWED: { label: "Runs at once", className: "border-transparent bg-emerald-50 text-emerald-800" },
  APPROVAL: { label: "Needs approval", className: "border-bronze-100 bg-bronze-50 text-bronze-dark" },
  FORBIDDEN: { label: "Not allowed", className: "border-transparent bg-muted text-muted-foreground" },
};

type ToolGroup = { id: string; title: string; tools: AdminAssistantTool[] };

/** Tools grouped by the permission catalog's categories (same grouping as Settings → AI permissions). */
function groupTools(tools: AdminAssistantTool[]): ToolGroup[] {
  const categoryOf = (tool: AdminAssistantTool) => {
    const domain = catalogItem(tool.catalogId)?.domain ?? "";
    return CATALOG_CATEGORIES.find((category) => category.domains.includes(domain))?.id ?? "other";
  };
  return [...CATALOG_CATEGORIES, { id: "other", title: "Other" }]
    .map((category) => ({ id: category.id, title: category.title, tools: tools.filter((tool) => categoryOf(tool) === category.id) }))
    .filter((group) => group.tools.length > 0);
}

export function ToolsTab({
  draft,
  update,
  errors,
  tools,
}: {
  draft: AssistantDraft;
  update: (patch: Partial<AssistantDraft>) => void;
  errors: AssistantFieldError[];
  /** tools the assistant's role can reach, with their matrix decision */
  tools: AdminAssistantTool[];
}) {
  const [query, setQuery] = useState("");
  const enabled = new Set(draft.tools);
  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matching = needle ? tools.filter((tool) => `${tool.title} ${tool.name}`.toLowerCase().includes(needle)) : tools;
    return groupTools(matching);
  }, [tools, query]);

  function setTool(name: string, on: boolean) {
    // keep the catalog order so the saved list is stable
    update({ tools: tools.filter((tool) => (tool.name === name ? on : enabled.has(tool.name))).map((tool) => tool.name) });
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <ToolbarSearch value={query} onChange={setQuery} placeholder="Search tools…" ariaLabel="Search tools" />
        <span className="text-xs text-muted-foreground sm:ml-auto">
          {draft.tools.length} of {tools.length} on
        </span>
        <div className="flex gap-1.5">
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => update({ tools: tools.map((tool) => tool.name) })}>
            All on
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => update({ tools: tools.filter((tool) => tool.defaultOn).map((tool) => tool.name) })}>
            Defaults
          </Button>
        </div>
      </div>
      <FieldMessage message={fieldError(errors, "tools")} />

      {groups.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">No tool matches “{query}”.</p>}
      {groups.map((group) => (
        <section key={group.id} aria-label={group.title} className="grid gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-bronze-dark">
            {group.title} <span className="font-normal normal-case tracking-normal text-muted-foreground">· {group.tools.filter((tool) => enabled.has(tool.name)).length} of {group.tools.length} on</span>
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {group.tools.map((tool) => {
              const id = `tool-${tool.name}`;
              const decision = DECISION_BADGE[tool.decision];
              return (
                <div key={tool.name} className="flex min-w-0 items-center gap-2.5 rounded-md border px-2.5 py-2">
                  <Switch id={id} checked={enabled.has(tool.name)} onCheckedChange={(on) => setTool(tool.name, on)} className="data-[state=checked]:bg-bronze" />
                  <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                    <span className="block truncate text-sm" title={tool.title}>{tool.title}</span>
                    <span className="block truncate font-mono text-[10px] text-muted-foreground">{tool.name}{tool.defaultOn ? "" : " · off by default"}</span>
                  </label>
                  <Badge variant="outline" className={`shrink-0 text-[10px] ${decision.className}`}>{decision.label}</Badge>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        “Runs at once” / “Needs approval” comes from the permission matrix, which applies to every assistant.{" "}
        <Link href={AI_PERMISSIONS_SETTINGS_HREF} className="inline-flex items-center gap-0.5 font-medium text-bronze-dark underline-offset-2 hover:underline">
          Settings → AI permissions <ExternalLink className="h-3 w-3" aria-hidden />
        </Link>
      </p>
    </div>
  );
}
