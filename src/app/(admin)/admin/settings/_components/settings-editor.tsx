"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, RotateCcw, Save, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DEFAULT_MAP_PROVIDER,
  MAP_AUX_SETTING_KEYS,
  MAP_PROVIDERS,
  getMapProvider,
} from "@/lib/map-providers";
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

/**
 * Curated dropdown for the map tiles provider. Replaces the old free-text
 * input: admins pick a provider (or a custom style URL) instead of typing
 * an arbitrary string, so the maps can never be broken by a typo.
 */
function MapProviderField({
  values,
  setValue,
}: {
  values: Record<string, string>;
  setValue: (key: string, v: string) => void;
}) {
  const selected = getMapProvider(values.mapProvider) ?? getMapProvider(DEFAULT_MAP_PROVIDER)!;
  const apiKey = values.mapProviderApiKey ?? "";
  const customUrl = values.mapCustomStyleUrl ?? "";
  const missingKey = selected.requiresKey && apiKey.trim() === "";
  const missingUrl = selected.needsCustomUrl && customUrl.trim() === "";

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="set-mapProvider">Map tiles provider</Label>
        <Select value={selected.id} onValueChange={(v) => setValue("mapProvider", v)}>
          <SelectTrigger id="set-mapProvider" className="w-full md:w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MAP_PROVIDERS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                <span className="flex items-center gap-2">
                  <span className="flex items-center gap-0.5" aria-hidden>
                    {p.swatch.map((c, i) => (
                      <span
                        key={i}
                        className="h-2.5 w-2.5 rounded-full border border-black/10"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </span>
                  <span className="font-medium">{p.vendor}</span>
                  <span className="text-muted-foreground">— {p.label}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="font-mono text-[11px] text-muted-foreground">mapProvider</p>
      </div>

      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-sm font-medium">{selected.vendor} · {selected.label}</p>
        <p className="mt-1 text-xs text-muted-foreground">{selected.description}</p>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{selected.licenseNote}</p>
        {missingKey && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-destructive">
            <TriangleAlert className="h-3 w-3" />
            No API key saved yet — maps will keep using the Positron fallback until a key is added below.
          </p>
        )}
        {missingUrl && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-destructive">
            <TriangleAlert className="h-3 w-3" />
            No style URL saved yet — maps will keep using the Positron fallback until a https style JSON URL is added below.
          </p>
        )}
      </div>

      {selected.requiresKey && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-mapProviderApiKey">API key</Label>
          <Input
            id="set-mapProviderApiKey"
            value={apiKey}
            onChange={(e) => setValue("mapProviderApiKey", e.target.value)}
            placeholder="Paste your MapTiler API key"
            className="font-mono text-xs"
            autoComplete="off"
          />
          <p className="font-mono text-[11px] text-muted-foreground">
            mapProviderApiKey —{" "}
            {selected.keySignupUrl && (
              <a href={selected.keySignupUrl} target="_blank" rel="noreferrer" className="underline">
                get a free key
              </a>
            )}
          </p>
        </div>
      )}

      {selected.needsCustomUrl && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-mapCustomStyleUrl">Custom style URL</Label>
          <Input
            id="set-mapCustomStyleUrl"
            value={customUrl}
            onChange={(e) => setValue("mapCustomStyleUrl", e.target.value)}
            placeholder="https://your-host.example.com/style.json"
            className="font-mono text-xs"
          />
          <p className="font-mono text-[11px] text-muted-foreground">
            mapCustomStyleUrl — must point to a MapLibre style JSON over https
          </p>
        </div>
      )}
    </div>
  );
}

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
              {g.key === "maps" && grouped[g.key].some((r) => r.key === "mapProvider") ? (
                <MapProviderField values={values} setValue={setValue} />
              ) : (
                grouped[g.key]
                  .filter((r) => !MAP_AUX_SETTING_KEYS.has(r.key))
                  .map((row) => (
                    <SettingField key={row.key} row={row} value={values[row.key] ?? ""} onChange={(v) => setValue(row.key, v)} />
                  ))
              )}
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
