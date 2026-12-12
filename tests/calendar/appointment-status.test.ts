/// <reference types="bun-types" />
import { describe, expect, test } from "bun:test";
import { APPOINTMENT_STATUSES } from "@/lib/services/appointment-shared";
import { REQUESTER_CANCELLABLE_STATUSES } from "@/lib/appointments/appointment-rules";

describe("appointment status contract", () => {
  test("statuses cover the full §12 lifecycle", () => {
    for (const status of ["REQUESTED", "PROPOSED", "SCHEDULED", "COMPLETED", "CANCELLED", "DECLINED", "NO_SHOW"] as const) {
      expect(APPOINTMENT_STATUSES).toContain(status);
    }
  });

  test("a requester may cancel an open or proposed request", () => {
    expect(REQUESTER_CANCELLABLE_STATUSES).toEqual(["REQUESTED", "SCHEDULED", "PROPOSED"]);
  });
});
