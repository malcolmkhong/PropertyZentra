/**
 * Traffic time buckets used by the map dropdown and by the server when saving
 * observations. Historical modes are the platform's own stored records; they
 * are not TomTom Historical Traffic Volume (which is unavailable in Malaysia).
 */
export const TRAFFIC_BUCKETS = [
  {
    value: "NOW",
    label: "Now",
    description: "Live traffic conditions. Use the latest API data.",
    hours: "Live",
  },
  {
    value: "EARLY_MORNING",
    label: "Early Morning",
    description: "Historical traffic records.",
    hours: "5:00 – 6:59 AM",
  },
  {
    value: "MORNING_PEAK",
    label: "Morning Peak",
    description: "Historical traffic records during rush hour.",
    hours: "7:00 – 9:59 AM",
  },
  {
    value: "AFTERNOON",
    label: "Afternoon",
    description: "Historical traffic records.",
    hours: "10:00 AM – 4:59 PM",
  },
  {
    value: "EVENING_PEAK",
    label: "Evening Peak",
    description: "Historical traffic records during rush hour.",
    hours: "5:00 – 7:59 PM",
  },
  {
    value: "NIGHT",
    label: "Night",
    description: "Historical traffic records.",
    hours: "8:00 – 10:59 PM",
  },
  {
    value: "LATE_NIGHT",
    label: "Late Night",
    description: "Historical traffic records.",
    hours: "11:00 PM – 4:59 AM",
  },
] as const;

export type TrafficBucket = (typeof TRAFFIC_BUCKETS)[number]["value"];

export const TRAFFIC_BUCKET_VALUES = TRAFFIC_BUCKETS.map((bucket) => bucket.value) as TrafficBucket[];

export function isTrafficBucket(value: string): value is TrafficBucket {
  return TRAFFIC_BUCKET_VALUES.includes(value as TrafficBucket);
}

export function trafficBucketLabel(value: TrafficBucket): string {
  return TRAFFIC_BUCKETS.find((bucket) => bucket.value === value)?.label ?? value;
}

export function trafficBucketDescription(value: TrafficBucket): string {
  return TRAFFIC_BUCKETS.find((bucket) => bucket.value === value)?.description ?? "";
}

/** Pure Malaysia time-of-day mapping; hour is 0–23. */
export function bucketForHour(hour: number): Exclude<TrafficBucket, "NOW"> {
  if (hour >= 5 && hour <= 6) return "EARLY_MORNING";
  if (hour >= 7 && hour <= 9) return "MORNING_PEAK";
  if (hour >= 10 && hour <= 16) return "AFTERNOON";
  if (hour >= 17 && hour <= 19) return "EVENING_PEAK";
  if (hour >= 20 && hour <= 22) return "NIGHT";
  return "LATE_NIGHT";
}

/** Current Malaysia time-of-day bucket. Safe on server (no external dependency). */
export function bucketForDate(date: Date): Exclude<TrafficBucket, "NOW"> {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const raw = parts.find((part) => part.type === "hour")?.value ?? "0";
  return bucketForHour(Number.parseInt(raw, 10));
}
