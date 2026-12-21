"use client";

/**
 * [INPUT]: depends on popover/badge UI primitives, owned /api/account/memory read, chat language strings and actor role
 * [OUTPUT]: exports MemoryChip — champagne-gold reply chip with owned-fact popover and Review memory link
 * [POS]: reply transparency control in components/chat; renders only ids from meta.memory, resolves values at open, never stores fact values in chat metadata
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fillText } from "@/lib/chat/chat-i18n";
import { apiJson } from "@/lib/core/api-client";
import { cn } from "@/lib/core/utils";
import type { ActorRole } from "@/lib/ai/assistants/types";
import type { ChatMemoryMeta } from "./chat-types";
import { useDock } from "./dock-context";

type MemoryRecord = {
  id: string;
  key: string;
  value: string;
  status: string;
};

type MemoryListResponse = { memories?: MemoryRecord[] };

function displayValue(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "string" ? parsed : JSON.stringify(parsed);
  } catch {
    return raw;
  }
}

function chipLabel(memory: ChatMemoryMeta, actorRole: ActorRole, t: ReturnType<typeof useDock>["t"]): string {
  const count = memory.used.length;
  const hasAgency = memory.used.some((item) => item.source === "agency");
  const hasAdmin = memory.used.some((item) => item.source === "admin");
  const hasPrivate = memory.used.some((item) => item.source === "private");
  const template = hasAdmin && !hasAgency && !hasPrivate
    ? t.adminMemory
    : hasAgency && hasPrivate
      ? t.privateAgencyMemory
      : hasAgency
        ? t.agencyMemory
        : actorRole === "ADMIN"
          ? t.adminMemory
          : actorRole === "AGENT"
            ? t.privateMemory
            : t.memoryUsed;
  return fillText(template, { count });
}

export function MemoryChip({ memory, actorRole }: {
  memory: ChatMemoryMeta;
  actorRole: ActorRole;
}) {
  const { t } = useDock();
  const [open, setOpen] = useState(false);
  const [shimmer, setShimmer] = useState(true);
  const [records, setRecords] = useState<Record<string, MemoryRecord> | null>(null);
  const [loadError, setLoadError] = useState(false);
  const shimmerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadGeneration = useRef(0);

  const restartShimmer = useCallback((duration = 2600) => {
    setShimmer(true);
    if (shimmerTimer.current) clearTimeout(shimmerTimer.current);
    shimmerTimer.current = setTimeout(() => setShimmer(false), duration);
  }, []);

  useEffect(() => {
    shimmerTimer.current = setTimeout(() => setShimmer(false), 2600);
    return () => {
      loadGeneration.current += 1;
      if (shimmerTimer.current) clearTimeout(shimmerTimer.current);
    };
  }, []);

  const loadRecords = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoadError(false);
    try {
      const data = await apiJson<MemoryListResponse>("/api/account/memory", { cache: "no-store" });
      if (generation !== loadGeneration.current) return;
      const byId: Record<string, MemoryRecord> = {};
      for (const record of data.memories ?? []) byId[record.id] = record;
      setRecords(byId);
    } catch {
      if (generation === loadGeneration.current) setLoadError(true);
    }
  }, []);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      restartShimmer(1800);
      void loadRecords();
    }
  };

  if (memory.used.length === 0) return null;
  const label = chipLabel(memory, actorRole, t);
  const loading = records === null && !loadError;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={fillText(t.memoryChipAria, { count: memory.used.length })}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-[#d4af6a]/45 bg-[#f7e7ce]/25 px-2.5 text-[11px] font-medium transition-colors hover:bg-[#f7e7ce]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4af6a] max-sm:h-11 max-sm:px-3 dark:bg-[#d4af6a]/10 dark:hover:bg-[#d4af6a]/20"
        >
          <Sparkles className="size-3 text-[#b08d57] dark:text-[#d4af6a]" aria-hidden />
          <span className={cn(shimmer ? "memory-chip-shimmer" : "memory-chip-gold")}>{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-80 p-3">
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">{t.memoryChipTitle}</p>
          <ul className="space-y-2">
            {memory.used.map((item) => {
              const record = records?.[item.id];
              return (
                <li key={item.id} className="rounded-md border px-2.5 py-2">
                  {record ? (
                    <p className="break-words text-xs font-medium text-foreground">{displayValue(record.value)}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {loading ? t.memoryLoading : loadError ? t.memoryUnavailable : t.memoryRemoved}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                    {record && <span className="max-w-full truncate font-mono">{record.key}</span>}
                    <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                      {item.layer === "core" ? t.memoryPinned : t.memoryRelevant}
                    </Badge>
                    {item.source === "agency" && (
                      <Badge variant="outline" className="h-4 px-1.5 text-[10px]">{t.memorySourceAgency}</Badge>
                    )}
                    {item.source === "admin" && (
                      <Badge variant="outline" className="h-4 px-1.5 text-[10px]">{t.memorySourceAdmin}</Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Link
            href="/account/home-search"
            className="inline-flex text-xs font-semibold text-bronze-dark underline underline-offset-2 hover:text-bronze dark:text-[#d4af6a]"
          >
            {t.reviewMemory}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
