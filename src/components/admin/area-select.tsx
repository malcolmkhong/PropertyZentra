"use client";

/** Area picker for admin create / edit forms: "No area" (`NO_SELECTION`) followed by "Name (State)" options. */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NO_SELECTION } from "@/lib/core/format";

export type AreaOption = { id: string; name: string; state: string };

export function AreaSelect({
  value,
  onValueChange,
  areas,
}: {
  /** Selected area id, or `NO_SELECTION`. */
  value: string;
  onValueChange: (value: string) => void;
  areas: AreaOption[];
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className="w-full"><SelectValue placeholder="Select area" /></SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_SELECTION}>No area</SelectItem>
        {areas.map((area) => (
          <SelectItem key={area.id} value={area.id}>{area.name} ({area.state})</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
