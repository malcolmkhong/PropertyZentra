"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, RotateCcw, Save, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type SettingRow = {
  key: string;
  value: string;
  group: string;
  label: string | null;
  updatedAt: string;
};

const GROUPS: { key: string; title: string; description: string }[] = [
  { key: "general", title: "General", description: "Site identity, contact details and footer content" },
  { key: "ai", title: "AI & Approvals", description: "Automation behaviour and the content approval pipeline" },
  { key: "listings", title: "Listings", description: "Listing lifecycle and featured placement rules" },
  { key: "data", title: "Data", description: "Data sourcing and market-facing disclosures" },
  { key: "maps", title: "Maps", description: "Map tiles provider for area and listing maps" },
];

const SWITCH_KEYS = new Set(["aiAutoPublish"]);
const NUMBER_KEYS = new Set(["listingExpiryDays", "featuredSlots"]);

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function SettingField({
  row,
  value,
  onChange,
}: {
  row: SettingRow;
  value: string;
  onChange: (v: string) => void;
}) {
  if (SWITCH_KEYS.has(row.key)) {
    const checked = value === "true";
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-3">
        <div>
          <Label htmlFor={`set-${row.key}`} className="cursor-pointer text-sm">{row.label ?? row.key}</Label>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{row.key}</p>
        </div>
        <Switch
          id={`set-${row.key}`}
          checked={checked}
          onCheckedChange={(v) => onChange(v ? "true" : "false")}
        />
      </div>
    );
  }
  if (NUMBER_KEYS.has(row.key)) {
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={`set-${row.key}`}>{row.label ?? row.key}</Label>
        <Input
          id={`set-${row.key}`}
          type="number"
          min={0}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full md:w-48"
        />
        <p className="font-mono text-[11px] text-muted-foreground">{row.key}</p>
      </div>
    );
  }
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`set-${row.key}`}>{row.label ?? row.key}</Label>
      <Input
        id={`set-${row.key}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(row.key.startsWith("heroImage") || row.key === "dataDisclaimer" ? "font-mono text-xs" : "")}
      />
      <p className="font-mono text-[11px] text-muted-foreground">{row.key}</p>
    </div>
  );
}

export function SettingsEditor({ initialItems }: { initialItems: SettingRow[] }) {
  const [items, setItems] = useState<SettingRow[]>(initialItems);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialItems.map((s) => [s.key, s.value])),
  );
  const [saving, setSaving] = useState(false);
  const original = useRef<Record<string, string>>(
    Object.fromEntries(initialItems.map((s) => [s.key, s.value])),
  );

  const dirtyKeys = useMemo(
    () => Object.keys(values).filter((k) => values[k] !== original.current[k]),
    [values],
  );

  const grouped = useMemo(() => {
    const map: Record<string, SettingRow[]> = {};
    for (const row of items) {
      const g = GROUPS.find((x) => x.key === row.group)?.key ?? "general";
      (map[g] ??= []).push(row);
    }
    return map;
  }, [items]);

  function setValue(key: string, v: string) {
    setValues((prev) => ({ ...prev, [key]: v }));
  }

  async function save(scope?: string[]) {
    const keys = scope ? dirtyKeys.filter((k) => scope.includes(k)) : dirtyKeys;
    if (keys.length === 0) { toast.info("No changes to save"); return; }
    setSaving(true);
    try {
      const payload = keys.map((key) => ({ key, value: values[key] }));
      const data = await apiJson<{ items: SettingRow[] }>('/api/admin/settings', {
        method: "PUT",
        body: JSON.stringify({ settings: payload }),
      });
      setItems(data.items);
      setValues(Object.fromEntries(data.items.map((s) => [s.key, s.value])));
      original.current = Object.fromEntries(data.items.map((s) => [s.key, s.value]));
      toast.success(`Saved ${keys.length} setting${keys.length === 1 ? "" : "s"} — change recorded in the audit log`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {GROUPS.filter((g) => grouped[g.key]?.length).map((g) => {
          const sectionKeys = grouped[g.key].map((r) => r.key);
          const sectionDirty = dirtyKeys.filter((k) => sectionKeys.includes(k));
          return (
          <Card key={g.key} className="rounded-lg border bg-card shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="font-serif text-base">{g.title}</CardTitle>
              <CardDescription>{g.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 p-4 pt-0">
              <Separator />
              {grouped[g.key].map((row) => (
                <SettingField key={row.key} row={row} value={values[row.key] ?? ""} onChange={(v) => setValue(row.key, v)} />
              ))}
              <p className="mt-auto text-[11px] text-muted-foreground">
                Last update: {grouped[g.key].length > 0 ? formatDateTime(grouped[g.key][0].updatedAt) : "—"}
              </p>
            </CardContent>
            <CardFooter className="flex items-center gap-3 border-t bg-muted/30 px-4 py-3">
              <p className="text-xs text-muted-foreground">
                {sectionDirty.length} unsaved change(s) in this section
              </p>
              <Button
                size="sm"
                className="ml-auto"
                onClick={() => save(sectionKeys)}
                disabled={saving || sectionDirty.length === 0}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes
              </Button>
            </CardFooter>
          </Card>
          );
        })}

        {/* Danger zone */}
        <Card className="rounded-lg border-destructive/40 bg-card shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-serif text-base text-destructive">
              <TriangleAlert className="h-4 w-4" /> Danger zone
            </CardTitle>
            <CardDescription>
              Resetting demo data wipes every table and re-runs the platform seed, restoring the original demo content.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive">
                  <RotateCcw className="h-4 w-4" /> Reset demo data
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle className="font-serif">Reset demo data?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Re-running the seed deletes all users, listings, content, agents and logs, then restores the original demo dataset. This operation must be executed by an operator from the server terminal — it cannot be triggered from the browser.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Close</AlertDialogCancel>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span tabIndex={0}>
                        <AlertDialogAction disabled className="bg-destructive text-white hover:bg-destructive/90">
                          Run seed
                        </AlertDialogAction>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      Run `bun prisma/seed.ts` from the server terminal
                    </TooltipContent>
                  </Tooltip>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
