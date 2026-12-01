"use client";

import { useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Bot,
  Building2,
  ChevronDown,
  Coins,
  Database,
  Loader2,
  RotateCcw,
  Save,
  ScrollText,
  ShieldCheck,
  TriangleAlert,
  Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AI_SETTING_KEYS } from "@/lib/ai-providers";
import { MAP_SETTING_KEYS } from "@/lib/map-providers";
import { MATRIX_SETTING_KEY } from "@/lib/ai/permission-catalog";
import { AiProviderSection } from "./ai-provider-section";
import { AutomationSection } from "./automation-section";
import { HeroImageField } from "./hero-image-field";
import { MapProviderField } from "./map-provider-field";
import { PaymentsSection } from "./payments-section";
import { AiPermissionsSection } from "./ai-permissions-section";

export type SettingRow = {
  key: string;
  value: string;
  group: string;
  label: string | null;
  updatedAt: string;
};

import { SettingField as SettingFieldBase } from "./setting-field";

type SectionDef = {
  id: string;
  title: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  keys: string[];
  custom: "ai" | "maps" | "hero" | "payments" | "ai-permissions" | "automation" | null;
  defaultOpen: boolean;
};

const PAYMENT_KEYS = [
  "creditsEnabled", "creditsWelcomeGrantSen", "creditsUsdToMyrRate", "creditsExemptRoles", "creditsPackagesSen",
  "paymentsStripeEnabled", "paymentsStripeSecretKey", "paymentsStripePublishableKey", "paymentsStripeWebhookSecret",
  "paymentsIpay88Enabled", "paymentsIpay88MerchantCode", "paymentsIpay88MerchantKey", "paymentsIpay88Sandbox",
];

/** Sections define the layout; any DB row whose key is not listed falls back to General. */
const SECTION_DEFS: SectionDef[] = [
  {
    id: "ai-provider",
    title: "AI provider",
    description: "Provider preset, credentials, model discovery and the usage ledger",
    icon: Bot,
    keys: [...AI_SETTING_KEYS],
    custom: "ai",
    defaultOpen: true,
  },
  {
    id: "ai-permissions",
    title: "AI permissions",
    description: "What the AI may do: allowed, approval required, or not allowed — enforced on the backend",
    icon: ShieldCheck,
    keys: [MATRIX_SETTING_KEY],
    custom: "ai-permissions",
    defaultOpen: false,
  },
  {
    id: "automation",
    title: "Content automation",
    description: "Publishing behaviour and the approval pipeline",
    icon: Workflow,
    keys: ["aiAutoPublish", "approvalPolicy"],
    custom: "automation",
    defaultOpen: false,
  },
  {
    id: "general",
    title: "General",
    description: "Hero images, site identity, contact details and footer content",
    icon: Building2,
    keys: ["siteName", "tagline", "contactEmail", "contactPhone", "officeAddress", "currency", "footerNote", "heroImage", "heroImageSecondary"],
    custom: "hero",
    defaultOpen: false,
  },
  {
    id: "listings",
    title: "Listings",
    description: "Listing lifecycle and featured placement rules",
    icon: ScrollText,
    keys: ["listingExpiryDays", "featuredSlots"],
    custom: null,
    defaultOpen: false,
  },
  {
    id: "data-maps",
    title: "Data & maps",
    description: "Data sourcing disclosures and the map tiles provider",
    icon: Database,
    keys: ["dataDisclaimer", ...MAP_SETTING_KEYS],
    custom: "maps",
    defaultOpen: false,
  },
  {
    id: "credits",
    title: "Credits & payments",
    description: "Credit policy, Stripe and iPay88 gateway credentials",
    icon: Coins,
    keys: [...PAYMENT_KEYS],
    custom: "payments",
    defaultOpen: false,
  },
];

const SECRET_KEYS = new Set(["paymentsStripeSecretKey", "paymentsStripeWebhookSecret", "paymentsIpay88MerchantKey", "aiApiKey"]);
/** rows rendered by the hero upload cards, never as generic inputs */
const HERO_KEYS = new Set(["heroImage", "heroImageSecondary"]);

/** Compatibility wrapper over the shared SettingField. */
function SettingField({
  row,
  value,
  onChange,
}: {
  row: SettingRow;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <SettingFieldBase
      rowKey={row.key}
      label={row.label ?? row.key}
      value={value}
      onChange={onChange}
      secret={SECRET_KEYS.has(row.key)}
    />
  );
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function SectionShell({
  id,
  title,
  description,
  icon: Icon,
  fieldCount,
  dirtyCount,
  defaultOpen,
  children,
}: {
  id: string;
  title: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  fieldCount: number;
  dirtyCount: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <section id={`settings-${id}`} className="scroll-mt-24">
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
              aria-expanded={open}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted/60">
                <Icon className="h-4 w-4 text-foreground/70" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-serif text-sm font-semibold">
                  {title}
                  {dirtyCount > 0 && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                      {dirtyCount} unsaved
                    </span>
                  )}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{description}</span>
              </span>
              <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:block">{fieldCount} field(s)</span>
              <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="border-t px-4 py-4">{children}</div>
          </CollapsibleContent>
        </div>
      </Collapsible>
    </section>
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

  /** bucket rows into sections; unknown keys are appended to General */
  const sections = useMemo(() => {
    const listed = new Set(SECTION_DEFS.flatMap((s) => s.keys));
    const buckets = SECTION_DEFS.map((def) => ({
      def,
      rows: items.filter((r) => def.keys.includes(r.key)),
    }));
    const leftover = items.filter((r) => !listed.has(r.key));
    const generalIdx = buckets.findIndex((b) => b.def.id === "general");
    if (generalIdx >= 0 && leftover.length > 0) buckets[generalIdx].rows = [...buckets[generalIdx].rows, ...leftover];
    return buckets;
  }, [items]);

  function setValue(key: string, v: string) {
    setValues((prev) => ({ ...prev, [key]: v }));
  }

  /** update a value without marking it dirty — for results the server already persisted (model sync) */
  function syncValue(key: string, v: string) {
    setValues((prev) => ({ ...prev, [key]: v }));
    original.current = { ...original.current, [key]: v };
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

  function scroll_to(id: string) {
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[210px_minmax(0,1fr)]">
      {/* Section rail (desktop) */}
      <nav aria-label="Settings sections" className="hidden lg:block">
        <div className="sticky top-20 flex flex-col gap-1 rounded-lg border bg-card p-2">
          <p className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Categories
          </p>
          {sections.map(({ def }) => {
            const sectionKeys = def.keys;
            const dirty = dirtyKeys.filter((k) => sectionKeys.includes(k)).length;
            return (
              <button
                key={def.id}
                type="button"
                onClick={() => scroll_to(def.id)}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
              >
                <def.icon className="h-3.5 w-3.5" />
                <span className="flex-1">{def.title}</span>
                {dirty > 0 && <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label={`${dirty} unsaved`} />}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => scroll_to("danger")}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-destructive/5 hover:text-destructive"
          >
            <TriangleAlert className="h-3.5 w-3.5" />
            <span className="flex-1">Danger zone</span>
          </button>
        </div>
      </nav>

      {/* Sections */}
      <div className="flex min-w-0 flex-col gap-4">
        {sections.map(({ def, rows }) => {
          const sectionDirty = dirtyKeys.filter((k) => def.keys.includes(k));
          const lastUpdate = rows.length > 0
            ? rows.reduce((max, r) => (r.updatedAt > max ? r.updatedAt : max), rows[0].updatedAt)
            : null;
          return (
            <SectionShell
              key={def.id}
              id={def.id}
              title={def.title}
              description={def.description}
              icon={def.icon}
              fieldCount={rows.length}
              dirtyCount={sectionDirty.length}
              defaultOpen={def.defaultOpen}
            >
              {def.custom === "ai" ? (
                <AiProviderSection
                  values={values}
                  setValue={setValue}
                  syncValue={syncValue}
                  dirty={sectionDirty.length > 0}
                />
              ) : def.custom === "ai-permissions" ? (
                <AiPermissionsSection
                  value={values[MATRIX_SETTING_KEY] ?? "{}"}
                  onChange={(v) => setValue(MATRIX_SETTING_KEY, v)}
                />
              ) : def.custom === "automation" ? (
                <AutomationSection values={values} setValue={setValue} />
              ) : def.custom === "payments" ? (
                <PaymentsSection rows={rows.map((r) => ({ key: r.key, label: r.label }))} values={values} setValue={setValue} />
              ) : def.custom === "hero" ? (
                <div className="flex flex-col gap-4">
                  <HeroImageField
                    kind="primary"
                    title="Homepage hero image"
                    slot="Top of the homepage — background behind the search bar"
                    dimensions="1920 × 1080 px (16:9)"
                    value={values["heroImage"] ?? ""}
                    onChange={(v) => setValue("heroImage", v)}
                  />
                  <HeroImageField
                    kind="secondary"
                    title="Secondary hero image"
                    slot="Bottom of the homepage — CTA band background"
                    dimensions="1920 × 640 px (3:1)"
                    value={values["heroImageSecondary"] ?? ""}
                    onChange={(v) => setValue("heroImageSecondary", v)}
                  />
                  {rows
                    .filter((row) => !HERO_KEYS.has(row.key))
                    .map((row) => (
                      <SettingField key={row.key} row={row} value={values[row.key] ?? ""} onChange={(v) => setValue(row.key, v)} />
                    ))}
                </div>
              ) : def.custom === "maps" ? (
                <div className="flex flex-col gap-4">
                  {rows
                    .filter((row) => !MAP_SETTING_KEYS.includes(row.key as (typeof MAP_SETTING_KEYS)[number]))
                    .map((row) => (
                      <SettingField key={row.key} row={row} value={values[row.key] ?? ""} onChange={(v) => setValue(row.key, v)} />
                    ))}
                  <MapProviderField values={values} setValue={setValue} />
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {rows.map((row) => (
                    <SettingField key={row.key} row={row} value={values[row.key] ?? ""} onChange={(v) => setValue(row.key, v)} />
                  ))}
                </div>
              )}

              {def.custom !== "ai" && rows.length > 0 && (
                <div className="mt-4 flex items-center gap-3 border-t pt-3">
                  <p className="text-[11px] text-muted-foreground">
                    {lastUpdate ? `Last update: ${formatDateTime(lastUpdate)}` : "—"}
                  </p>
                  <Button
                    size="sm"
                    className="ml-auto"
                    onClick={() => save(def.keys)}
                    disabled={saving || sectionDirty.length === 0}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes
                  </Button>
                </div>
              )}
              {def.custom === "ai" && (
                <div className="mt-4 flex items-center gap-3 border-t pt-3">
                  <p className="text-[11px] text-muted-foreground">
                    Credentials are stored in the platform database; every change is audit-logged.
                  </p>
                  <Button
                    size="sm"
                    className="ml-auto"
                    onClick={() => save(def.keys)}
                    disabled={saving || sectionDirty.length === 0}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes
                  </Button>
                </div>
              )}
            </SectionShell>
          );
        })}

        {/* Danger zone */}
        <section id="settings-danger" className="scroll-mt-24">
          <Collapsible>
            <div className="overflow-hidden rounded-lg border border-destructive/40 bg-card shadow-sm">
              <CollapsibleTrigger asChild>
                <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-destructive/5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-destructive/10">
                    <TriangleAlert className="h-4 w-4 text-destructive" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-serif text-sm font-semibold text-destructive">Danger zone</span>
                    <span className="block truncate text-xs text-muted-foreground">Reset the platform to its seeded demo dataset</span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform [[data-state=open]>&]:rotate-180" />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="border-t px-4 py-4">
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
                </div>
              </CollapsibleContent>
            </div>
          </Collapsible>
        </section>
      </div>
    </div>
  );
}
