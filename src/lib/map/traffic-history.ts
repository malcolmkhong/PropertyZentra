/** Pure aggregation helpers for stored traffic observations. */
import type { TrafficLine } from "./traffic-types";

/**
 * Average repeated observations per road fragment. `payload` is the JSON
 * TrafficLine[] saved by the demand-driven feed, sorted newest first by the
 * caller; the newest observation supplies coordinates and road class.
 */
export function aggregateHistoricalLines(observations: { capturedAt: Date; payload: string }[]): TrafficLine[] {
  type Aggregate = {
    line: TrafficLine;
    currentTotal: number;
    currentCount: number;
    freeTotal: number;
    freeCount: number;
    ratioTotal: number;
    ratioCount: number;
    closed: boolean;
  };
  const groups = new Map<string, Aggregate>();

  for (const observation of observations) {
    let lines: TrafficLine[] = [];
    try {
      const parsed = JSON.parse(observation.payload);
      if (Array.isArray(parsed)) lines = parsed as TrafficLine[];
    } catch {
      continue;
    }

    for (const line of lines) {
      const existing = groups.get(line.id);
      if (!existing) {
        groups.set(line.id, {
          line: { ...line },
          currentTotal: line.currentSpeed ?? 0,
          currentCount: line.currentSpeed == null ? 0 : 1,
          freeTotal: line.freeFlowSpeed ?? 0,
          freeCount: line.freeFlowSpeed == null ? 0 : 1,
          ratioTotal: line.speedRatio ?? 0,
          ratioCount: line.speedRatio == null ? 0 : 1,
          closed: line.roadClosure,
        });
        continue;
      }
      if (line.currentSpeed != null) {
        existing.currentTotal += line.currentSpeed;
        existing.currentCount += 1;
      }
      if (line.freeFlowSpeed != null) {
        existing.freeTotal += line.freeFlowSpeed;
        existing.freeCount += 1;
      }
      if (line.speedRatio != null) {
        existing.ratioTotal += line.speedRatio;
        existing.ratioCount += 1;
      }
      existing.closed = existing.closed || line.roadClosure;
    }
  }

  return [...groups.values()]
    .map((group) => ({
      ...group.line,
      currentSpeed: group.currentCount > 0 ? group.currentTotal / group.currentCount : null,
      freeFlowSpeed: group.freeCount > 0 ? group.freeTotal / group.freeCount : null,
      speedRatio: group.ratioCount > 0 ? group.ratioTotal / group.ratioCount : null,
      roadClosure: group.closed,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
