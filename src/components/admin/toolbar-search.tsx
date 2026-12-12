"use client";

/** Toolbar search box with a leading magnifier icon (admin list toolbars). */
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export function ToolbarSearch({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  return (
    <div className="relative sm:w-64">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pl-8"
        aria-label={ariaLabel}
      />
    </div>
  );
}
