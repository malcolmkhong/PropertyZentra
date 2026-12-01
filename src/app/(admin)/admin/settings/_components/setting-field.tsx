"use client";

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const SWITCH_KEYS = new Set(["aiAutoPublish", "creditsEnabled", "paymentsStripeEnabled", "paymentsIpay88Enabled", "paymentsIpay88Sandbox"]);
const NUMBER_KEYS = new Set(["listingExpiryDays", "featuredSlots", "creditsWelcomeGrantSen"]);

/** One generic settings field (switch / number / text) used across sections. */
export function SettingField({
  rowKey,
  label,
  value,
  onChange,
  secret,
}: {
  rowKey: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  secret?: boolean;
}) {
  if (SWITCH_KEYS.has(rowKey)) {
    const checked = value === "true";
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-3">
        <div>
          <Label htmlFor={`set-${rowKey}`} className="cursor-pointer text-sm">{label}</Label>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{rowKey}</p>
        </div>
        <Switch id={`set-${rowKey}`} checked={checked} onCheckedChange={(v) => onChange(v ? "true" : "false")} />
      </div>
    );
  }
  if (NUMBER_KEYS.has(rowKey)) {
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={`set-${rowKey}`}>{label}</Label>
        <Input id={`set-${rowKey}`} type="number" min={0} value={value} onChange={(e) => onChange(e.target.value)} className="w-full md:w-48" />
        <p className="font-mono text-[11px] text-muted-foreground">{rowKey}</p>
      </div>
    );
  }
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`set-${rowKey}`}>{label}</Label>
      <Input
        id={`set-${rowKey}`}
        value={value}
        type={secret ? "password" : "text"}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        className={cn(rowKey === "dataDisclaimer" ? "font-mono text-xs" : "")}
      />
      <p className="font-mono text-[11px] text-muted-foreground">{rowKey}</p>
    </div>
  );
}
