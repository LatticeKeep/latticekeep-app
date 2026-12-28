import { describe, it, expect } from "vitest";
import { getRequesterIp } from "@/lib/requester-ip";

describe("getRequesterIp", () => {
  it("returns x-real-ip when present", () => {
    const req = new Request("http://localhost", {
      headers: { "x-real-ip": "203.0.113.42" },
    });
    expect(getRequesterIp(req)).toBe("203.0.113.42");
  });

  it("returns 'unknown' when x-real-ip is missing", () => {
    const req = new Request("http://localhost");
    expect(getRequesterIp(req)).toBe("unknown");
  });

  it("returns 'unknown' when x-real-ip is empty", () => {
    const req = new Request("http://localhost", {
      headers: { "x-real-ip": "" },
    });
    expect(getRequesterIp(req)).toBe("unknown");
  });

  it("trims whitespace from x-real-ip", () => {
    const req = new Request("http://localhost", {
      headers: { "x-real-ip": "  10.0.0.1  " },
    });
    expect(getRequesterIp(req)).toBe("10.0.0.1");
  });

  it("does not use x-forwarded-for", () => {
    const req = new Request("http://localhost", {
      headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
    });
    expect(getRequesterIp(req)).toBe("unknown");
  });

  it("handles IPv6 addresses", () => {
    const req = new Request("http://localhost", {
      headers: { "x-real-ip": "2001:db8::1" },
    });
    expect(getRequesterIp(req)).toBe("2001:db8::1");
  });

  it("rejects overly long values", () => {
    const req = new Request("http://localhost", {
      headers: { "x-real-ip": "a".repeat(100) },
    });
    expect(getRequesterIp(req)).toBe("unknown");
  });
});
