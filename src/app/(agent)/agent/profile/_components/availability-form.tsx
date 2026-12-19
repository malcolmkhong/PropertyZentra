"use client";

/**
 * [INPUT]: depends on /api/agent/availability and the AvailabilityConfig shape
 * [OUTPUT]: exports AvailabilityForm for the agent profile page
 * [POS]: client editor for viewing working hours, slot length, notice and days off
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type Availability = {
  workingHours: { start: string; end: string };
  slotMinutes: number;
  gapMinutes: number;
  maxPerDay: number;
  daysOff: number[];
  minNoticeMinutes: number;
  maxDaysAhead: number;
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function AvailabilityForm() {
  const [value, setValue] = useState<Availability | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void apiJson<{ availability: Availability }>("/api/agent/availability")
      .then((data) => setValue(data.availability))
      .catch((e) => toast.error(errorMessage(e, "Could not load availability")));
  }, []);

  if (!value) return <p className="text-sm text-muted-foreground">Loading viewing availability…</p>;

  const set = <K extends keyof Availability>(key: K, next: Availability[K]) => setValue({ ...value, [key]: next });
  const toggleDay = (day: number, on: boolean) => set("daysOff", on ? [...new Set([...value.daysOff, day])] : value.daysOff.filter((d) => d !== day));

  async function save() {
    setSaving(true);
    try {
      const data = await apiJson<{ availability: Availability }>("/api/agent/availability", { method: "PUT", body: JSON.stringify(value) });
      setValue(data.availability);
      toast.success("Viewing availability saved");
    } catch (e) {
      toast.error(errorMessage(e, "Could not save availability"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="grid gap-4 rounded-lg border bg-card p-5">
      <div>
        <h3 className="font-serif text-base font-semibold">Viewing availability</h3>
        <p className="text-xs text-muted-foreground">Controls the slots buyers can request and when they can book them.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2"><Label htmlFor="av-start">Start time</Label><Input id="av-start" type="time" value={value.workingHours.start} onChange={(e) => set("workingHours", { ...value.workingHours, start: e.target.value })} /></div>
        <div className="grid gap-2"><Label htmlFor="av-end">End time</Label><Input id="av-end" type="time" value={value.workingHours.end} onChange={(e) => set("workingHours", { ...value.workingHours, end: e.target.value })} /></div>
        <div className="grid gap-2"><Label htmlFor="av-slot">Slot length (minutes)</Label><Input id="av-slot" type="number" min={15} max={240} value={value.slotMinutes} onChange={(e) => set("slotMinutes", Number(e.target.value))} /></div>
        <div className="grid gap-2"><Label htmlFor="av-gap">Gap between viewings (minutes)</Label><Input id="av-gap" type="number" min={0} max={120} value={value.gapMinutes} onChange={(e) => set("gapMinutes", Number(e.target.value))} /></div>
        <div className="grid gap-2"><Label htmlFor="av-max">Max viewings per day (0 = no cap)</Label><Input id="av-max" type="number" min={0} max={50} value={value.maxPerDay} onChange={(e) => set("maxPerDay", Number(e.target.value))} /></div>
        <div className="grid gap-2"><Label htmlFor="av-notice">Minimum notice (minutes)</Label><Input id="av-notice" type="number" min={0} max={10080} value={value.minNoticeMinutes} onChange={(e) => set("minNoticeMinutes", Number(e.target.value))} /></div>
        <div className="grid gap-2"><Label htmlFor="av-ahead">Book up to (days ahead)</Label><Input id="av-ahead" type="number" min={1} max={365} value={value.maxDaysAhead} onChange={(e) => set("maxDaysAhead", Number(e.target.value))} /></div>
      </div>
      <div className="grid gap-2">
        <Label>Days off</Label>
        <div className="flex flex-wrap gap-3">
          {DAYS.map((label, day) => (
            <label key={label} className="flex items-center gap-1.5 text-sm">
              <Checkbox checked={value.daysOff.includes(day)} onCheckedChange={(checked) => toggleDay(day, checked === true)} /> {label}
            </label>
          ))}
        </div>
      </div>
      <div><Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save availability"}</Button></div>
    </section>
  );
}
