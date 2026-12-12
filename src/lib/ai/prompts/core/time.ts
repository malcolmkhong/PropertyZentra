/** Malaysia-time date facts used by the final "Today" section. */
import { APP_TIME_ZONE } from "@/lib/core/format";

export type MalaysiaNow = { text: string; month: string; year: string };

/** "Monday, 7 December 2026, 11:40 am" in Malaysia time. */
export function malaysiaNow(now: Date): MalaysiaNow {
  const part = (options: Intl.DateTimeFormatOptions) => now.toLocaleString("en-MY", { ...options, timeZone: APP_TIME_ZONE });
  return {
    text: `${part({ weekday: "long" })}, ${part({ day: "numeric", month: "long", year: "numeric" })}, ${part({ hour: "numeric", minute: "2-digit", hour12: true })}`,
    month: part({ month: "long", year: "numeric" }),
    year: part({ year: "numeric" }),
  };
}
