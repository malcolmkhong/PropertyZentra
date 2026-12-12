"use client";

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectWithCustom, type SelectOption } from "@/components/shared/select-with-custom";
import { cn } from "@/lib/core/utils";

/** Boolean keys rendered as a switch ("true" / "false"). */
const SWITCH_KEYS = new Set(["creditsEnabled", "paymentsStripeEnabled", "paymentsIpay88Enabled", "paymentsIpay88Sandbox"]);

/** Curated choices for keys that should never be free-typed. */
const SELECT_PRESETS: Record<string, SelectOption[]> = {
  currency: [
    { value: "MYR", label: "MYR — Malaysian Ringgit (RM)", hint: "recommended for a Malaysian site" },
    { value: "USD", label: "USD — US Dollar ($)" },
    { value: "SGD", label: "SGD — Singapore Dollar (S$)" },
  ],
};

/** Numeric keys rendered as preset dropdowns (custom values remain possible). */
const NUMBER_PRESETS: Record<string, SelectOption[]> = {
  listingExpiryDays: [
    { value: "30", label: "30 days", hint: "fast turnover" },
    { value: "60", label: "60 days", hint: "default" },
    { value: "90", label: "90 days", hint: "standard listings" },
    { value: "180", label: "180 days", hint: "long campaigns" },
    { value: "365", label: "365 days", hint: "a full year" },
  ],
  featuredSlots: [
    { value: "1", label: "1 slot — exclusive spotlight" },
    { value: "3", label: "3 slots", hint: "default" },
    { value: "5", label: "5 slots" },
    { value: "10", label: "10 slots", hint: "high competition" },
  ],
  creditsWelcomeGrantSen: [
    { value: "500", label: "500 sen — RM 5.00", hint: "welcome bonus" },
    { value: "1000", label: "1,000 sen — RM 10.00", hint: "default" },
    { value: "2000", label: "2,000 sen — RM 20.00" },
    { value: "5000", label: "5,000 sen — RM 50.00" },
  ],
  creditsDailyFreeMessages: [
    { value: "0", label: "Off — every message is charged" },
    { value: "5", label: "5 messages a day" },
    { value: "10", label: "10 messages a day", hint: "default" },
    { value: "20", label: "20 messages a day" },
  ],
  creditsUsdToMyrRate: [
    { value: "4.30", label: "4.30 — pegged low" },
    { value: "4.40", label: "4.40" },
    { value: "4.50", label: "4.50" },
    { value: "4.70", label: "4.70 — pegged high", hint: "default" },
  ],
};

/** Roles that can be exempted from credit deduction (creditsExemptRoles). */
const EXEMPT_ROLE_OPTIONS: { value: string; label: string }[] = [
  { value: "ADMIN", label: "ADMIN — platform administrators" },
  { value: "AGENT", label: "AGENT — listing agents" },
  { value: "USER", label: "USER — normal members (not recommended)" },
];

function parseRoles(value: string): string[] {
  return value.split(",").map((role) => role.trim().toUpperCase()).filter(Boolean);
}

/** One generic settings field (switch / role checkboxes / dropdown / text) used across sections. */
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
        <Switch id={`set-${rowKey}`} checked={checked} onCheckedChange={(checked) => onChange(checked ? "true" : "false")} />
      </div>
    );
  }

  // Role exemptions — a checkbox group, not free-typed comma lists
  if (rowKey === "creditsExemptRoles") {
    const exemptRoles = parseRoles(value);
    const toggleRole = (role: string) => {
      const nextRoles = exemptRoles.includes(role)
        ? exemptRoles.filter((exempt) => exempt !== role)
        : [...exemptRoles, role];
      // keep the canonical order of EXEMPT_ROLE_OPTIONS when serialising
      onChange(EXEMPT_ROLE_OPTIONS.map((option) => option.value).filter((option) => nextRoles.includes(option)).join(","));
    };
    return (
      <div className="grid gap-2">
        <Label>Roles exempt from credit deduction</Label>
        <div className="grid gap-1.5 rounded-lg border bg-muted/30 p-3">
          {EXEMPT_ROLE_OPTIONS.map((role) => {
            const checkboxId = `set-creditsExemptRoles-${role.value}`;
            return (
              <label key={role.value} htmlFor={checkboxId} className="flex cursor-pointer items-center gap-2.5 text-sm">
                <Checkbox
                  id={checkboxId}
                  checked={exemptRoles.includes(role.value)}
                  onCheckedChange={() => toggleRole(role.value)}
                  aria-label={`Exempt ${role.value} from credit deduction`}
                />
                <span>{role.label}</span>
              </label>
            );
          })}
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          {rowKey} = {exemptRoles.length > 0 ? exemptRoles.join(", ") : "(none — every role pays)"}
        </p>
      </div>
    );
  }

  // Curated dropdowns (currency, …) with a custom escape hatch
  if (SELECT_PRESETS[rowKey]) {
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={`set-${rowKey}`}>{label}</Label>
        <SelectWithCustom
          id={`set-${rowKey}`}
          ariaLabel={label}
          value={value}
          onChange={onChange}
          options={SELECT_PRESETS[rowKey]}
          customItemLabel="Type a custom currency code…"
          customPlaceholder="e.g. EUR"
          selectPlaceholder="Select a currency"
          emptyHint="No currencies defined — type a 3-letter ISO code instead."
        />
        <p className="font-mono text-[11px] text-muted-foreground">{rowKey}</p>
      </div>
    );
  }

  // Numeric keys with sensible presets
  if (NUMBER_PRESETS[rowKey]) {
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={`set-${rowKey}`}>{label}</Label>
        <SelectWithCustom
          id={`set-${rowKey}`}
          ariaLabel={label}
          value={value}
          onChange={onChange}
          options={NUMBER_PRESETS[rowKey]}
          customItemLabel="Type a custom number…"
          customPlaceholder="Enter a number"
          selectPlaceholder="Select a value"
          customInputType="number"
        />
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
