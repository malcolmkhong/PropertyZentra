/// <reference types="bun-types" />
/**
 * Refactor baseline for the pure helper files in `src/lib`.
 * These tests lock current public behaviour before files move into domain folders.
 * After each move, imports change but outputs must stay identical.
 */
import { describe, expect, test } from "bun:test";
import { formatRM, formatSen, formatCredits, formatTokens, splitList, enumCodeLabel } from "@/lib/core/format";
import { readPagination } from "@/lib/core/pagination";
import { parsePropertyFilters, toPlainParams } from "@/lib/property/client/property-filters";
import { savedSearchParams, suggestSearchName } from "@/lib/property/client/saved-search-params";
import { cn } from "@/lib/core/utils";
import {
  PROPERTY_STATUS_BADGE, AGENT_LISTING_STATUS_BADGE, ENQUIRY_STATUS_BADGE, VIEWING_STATUS_BADGE,
  LEAD_STATUS_BADGE, CREDIT_REASON_BADGE,
} from "@/lib/core/status-badges";
import { REQUESTER_CANCELLABLE_STATUSES, REQUESTER_CANCEL_NOTE } from "@/lib/appointments/appointment-rules";

describe("core/format baseline", () => {
  test("money helpers", () => {
    expect(formatRM(1234567)).toBe("RM 1,234,567");
    expect(formatRM(1_250_000, { compact: true })).toBe("RM 1.25m");
    expect(formatRM(undefined)).toBe("—");
    expect(formatSen(1250)).toBe("RM 12.50");
    expect(formatCredits(8)).toBe("8 sen");
    expect(formatCredits(120)).toBe("RM 1.20");
    expect(formatTokens(12400)).toBe("12.4K");
  });

  test("list and enum helpers", () => {
    expect(splitList("a, b,,c")).toEqual(["a", "b", "c"]);
    expect(enumCodeLabel("PENDING_REVIEW")).toBe("Pending Review");
  });
});

describe("core/pagination baseline", () => {
  test("page and pageSize defaults and bounds", () => {
    expect(readPagination(new URLSearchParams(""), { defaultPageSize: 20, maxPageSize: 100 })).toEqual({ page: 1, pageSize: 20, skip: 0 });
    expect(readPagination(new URLSearchParams("page=3&pageSize=10"), { defaultPageSize: 20, maxPageSize: 100 })).toEqual({ page: 3, pageSize: 10, skip: 20 });
    expect(readPagination(new URLSearchParams("page=0&pageSize=999"), { defaultPageSize: 20, maxPageSize: 100 })).toEqual({ page: 1, pageSize: 100, skip: 0 });
  });
});

describe("property/filters baseline", () => {
  test("plain params drop page", () => {
    expect(toPlainParams({ area: "Cheras", page: "2", empty: "" })).toEqual({ area: "Cheras" });
  });

  test("parsePropertyFilters keeps valid values", () => {
    const f = parsePropertyFilters({ area: "cheras", type: "CONDOMINIUM", listingType: "RENT", maxPrice: "500000", beds: "3", sort: "bad", page: "2" });
    expect(f.area).toBe("cheras");
    expect(f.type).toBe("CONDOMINIUM");
    expect(f.listingType).toBe("RENT");
    expect(f.maxPrice).toBe(500000);
    expect(f.beds).toBe(3);
    expect(f.page).toBe(2);
    expect(f.sort).toBeUndefined();
  });
});

describe("property/saved-search-params baseline", () => {
  test("stored query is sorted and typed", () => {
    const q = savedSearchParams({ area: "cheras", maxPrice: "500000", beds: "3", listingType: "SALE", type: "CONDOMINIUM", sort: "price_asc", page: "2" });
    expect(JSON.stringify(q)).toBe('{"area":"cheras","beds":3,"listingType":"SALE","maxPrice":500000,"type":"CONDOMINIUM"}');
  });

  test("suggested name", () => {
    const name = suggestSearchName({ area: "cheras", maxPrice: "500000", listingType: "SALE", type: "CONDOMINIUM" });
    expect(name.length).toBeLessThanOrEqual(60);
    expect(name.toLowerCase()).toContain("cheras");
  });
});

describe("shared UI helpers baseline", () => {
  test("cn merges tailwind classes", () => {
    expect(cn("px-2", "px-4", "text-sm")).toBe("px-4 text-sm");
  });

  test("badge maps keep their class strings", () => {
    expect(PROPERTY_STATUS_BADGE.ACTIVE).toBe("");
    expect(AGENT_LISTING_STATUS_BADGE.ACTIVE).toBe("border-emerald-200 bg-emerald-50 text-emerald-800");
    expect(ENQUIRY_STATUS_BADGE.NEW).toBe("border-bronze-light bg-bronze-100 text-bronze-dark");
    expect(VIEWING_STATUS_BADGE.SCHEDULED).toBe("border-emerald-200 bg-emerald-50 text-emerald-800");
    expect(LEAD_STATUS_BADGE.CONVERTED).toBe("border-transparent bg-emerald-700 text-white");
    expect(CREDIT_REASON_BADGE.PURCHASE).toBe("border-transparent bg-emerald-700 text-white");
  });
});

describe("appointments/rules baseline", () => {
  test("requester cancel constants", () => {
    expect(REQUESTER_CANCELLABLE_STATUSES).toEqual(["REQUESTED", "SCHEDULED", "PROPOSED"]);
    expect(REQUESTER_CANCEL_NOTE).toBe("Cancelled by requester");
  });
});
