/** Dock-only time formats (relative time in the dock language, clock). Credits / tokens / USD: @/lib/format. */
import { APP_TIME_ZONE } from "@/lib/core/format";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";

const RELATIVE_LOCALE: Record<ChatLanguage, string> = { en: "en-MY", zh: "zh-CN", ms: "ms-MY" };
const RELATIVE_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [["minute", 60], ["hour", 24], ["day", 30], ["month", 12], ["year", Infinity]];

/** "5 min ago" / "5 分钟前" / "5 min lalu" in the dock's language. */
export function formatRelative(iso: string, language: ChatLanguage): string {
  const format = new Intl.RelativeTimeFormat(RELATIVE_LOCALE[language], { numeric: "auto", style: "short" });
  let amount = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(amount) < size) return format.format(amount, unit);
    amount = Math.round(amount / size);
  }
  return format.format(amount, "year");
}

/** Malaysia is UTC+8 all year (no daylight saving). */
const MALAYSIA_OFFSET_MS = 8 * 60 * 60_000;

/** The next midnight in Malaysia time after `now` (when the daily free messages reset). */
export function nextMalaysiaMidnight(now: number = Date.now()): string {
  const local = now + MALAYSIA_OFFSET_MS;
  const nextLocalMidnight = Math.floor(local / 86_400_000) * 86_400_000 + 86_400_000;
  return new Date(nextLocalMidnight - MALAYSIA_OFFSET_MS).toISOString();
}

/** "3h 20m" / "45m" until `iso` (at least 1m; hours and minutes read the same in the three dock languages). */
export function durationUntil(iso: string, now: number = Date.now()): string {
  const minutes = Math.max(1, Math.ceil((new Date(iso).getTime() - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/**
 * "Resets at 12:00 am Malaysia time (in 3h 20m)" (G17): the server's reset time (`freeResetsAt`), or
 * the next Malaysia midnight when an older server sent none.
 */
export function resetLine(template: string, resetsAt: string | null | undefined, now: number = Date.now()): string {
  const at = resetsAt && Number.isFinite(Date.parse(resetsAt)) && Date.parse(resetsAt) > now ? resetsAt : nextMalaysiaMidnight(now);
  return fillText(template, { in: durationUntil(at, now) });
}

/** Time of day in Malaysia time: "10:42". */
export function formatClock(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-MY", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: APP_TIME_ZONE });
}
