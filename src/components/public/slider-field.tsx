"use client";

import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";

/** Labelled slider row with a live value readout, used by the home-loan, banking and investment calculators. */
export function SliderField({
  id,
  label,
  display,
  min,
  max,
  step,
  value,
  onChange,
}: {
  id: string;
  label: string;
  display: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-sm text-muted-foreground">
          {label}
        </Label>
        <span className="text-sm font-semibold tabular-nums text-foreground">{display}</span>
      </div>
      <Slider
        id={id}
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(values: number[]) => onChange(values[0] ?? value)}
      />
    </div>
  );
}
