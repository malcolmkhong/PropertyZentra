/// <reference types="bun-types" />
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { getAgentAvailability, listAvailableSlots } from "@/lib/services/appointment-availability";
import { malaysiaIsoDate } from "@/lib/core/format";

const email = "availability-test-agent@example.com";
let agentId = "";

beforeAll(async () => {
  const agent = await db.user.create({
    data: {
      email,
      password: "not-a-real-password",
      name: "Availability Test Agent",
      role: "AGENT",
      agentStatus: "APPROVED",
      availability: JSON.stringify({
        workingHours: { start: "09:00", end: "18:00" },
        slotMinutes: 60,
        gapMinutes: 15,
        maxPerDay: 5,
        daysOff: [0],
        minNoticeMinutes: 0,
        maxDaysAhead: 60,
      }),
    },
    select: { id: true },
  });
  agentId = agent.id;
});

afterAll(async () => {
  await db.appointment.deleteMany({ where: { agentId } });
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
});


/** Next Malaysia calendar day matching the predicate, starting tomorrow (within maxDaysAhead). */
function futureDay(accept: (weekday: number) => boolean): string {
  for (let offset = 1; offset <= 50; offset++) {
    const day = malaysiaIsoDate(new Date(Date.now() + offset * 24 * 60 * 60 * 1000));
    const weekday = new Date(`${day}T12:00:00+08:00`).getUTCDay();
    if (accept(weekday)) return day;
  }
  throw new Error("No matching future day within 50 days");
}

describe("agent availability", () => {
  test("saved working hours are read back", async () => {
    const availability = await getAgentAvailability(agentId);
    expect(availability.workingHours.start).toBe("09:00");
    expect(availability.workingHours.end).toBe("18:00");
    expect(availability.slotMinutes).toBe(60);
    expect(availability.gapMinutes).toBe(15);
    expect(availability.daysOff).toEqual([0]);
  });

  test("slot generation returns a working-day grid", async () => {
    const workingDay = futureDay((weekday) => weekday !== 0);
    const slots = await listAvailableSlots({ agentId, date: workingDay });
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.every((slot) => typeof slot.available === "boolean")).toBe(true);
    // 09:00 Malaysia time is 01:00 UTC
    expect(slots[0].start).toBe(new Date(`${workingDay}T09:00:00+08:00`).toISOString());
  });

  test("a day off has no slots", async () => {
    const sunday = futureDay((weekday) => weekday === 0);
    const slots = await listAvailableSlots({ agentId, date: sunday });
    expect(slots).toEqual([]);
  });

  test("a date outside the booking horizon yields no slots", async () => {
    const slots = await listAvailableSlots({ agentId, date: malaysiaIsoDate(new Date(Date.now() + 400 * 24 * 60 * 60 * 1000)) });
    expect(slots).toEqual([]);
  });
});
