import { describe, expect, test } from "bun:test";
import { clientIpFromHeaders } from "@/lib/core/request-ip";

describe("clientIpFromHeaders", () => {
  test("prefers Fly-Client-IP over proxy headers", () => {
    const headers = new Headers({
      "fly-client-ip": "203.0.113.5",
      "x-forwarded-for": "198.51.100.7, 10.0.0.1",
    });
    expect(clientIpFromHeaders(headers)).toBe("203.0.113.5");
  });

  test("uses the first X-Forwarded-For value when Fly header is absent", () => {
    const headers = new Headers({ "x-forwarded-for": " 198.51.100.7 , 10.0.0.1" });
    expect(clientIpFromHeaders(headers)).toBe("198.51.100.7");
  });

  test("falls back to X-Real-IP and then to the caller fallback", () => {
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "192.0.2.9" }))).toBe("192.0.2.9");
    expect(clientIpFromHeaders(new Headers(), "local")).toBe("local");
  });
});
