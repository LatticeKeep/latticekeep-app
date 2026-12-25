import { describe, it, expect } from "vitest";
import { decimalToStroops } from "@/lib/proposal-tx";

describe("decimalToStroops", () => {
  it("converts whole XLM to stroops", () => {
    expect(decimalToStroops("10")).toBe(100_000_000n);
  });

  it("converts 1 XLM", () => {
    expect(decimalToStroops("1")).toBe(10_000_000n);
  });

  it("converts minimum stroop (0.0000001)", () => {
    expect(decimalToStroops("0.0000001")).toBe(1n);
  });

  it("converts fractional XLM (1.5)", () => {
    expect(decimalToStroops("1.5")).toBe(15_000_000n);
  });

  it("converts precise decimal (123.4567890)", () => {
    expect(decimalToStroops("123.4567890")).toBe(1_234_567_890n);
  });

  it("converts amount with trailing zeros (10.0000000)", () => {
    expect(decimalToStroops("10.0000000")).toBe(100_000_000n);
  });

  it("converts small fractional (0.001)", () => {
    expect(decimalToStroops("0.001")).toBe(10_000n);
  });

  it("rejects negative amount", () => {
    expect(() => decimalToStroops("-1")).toThrow("Invalid amount");
  });

  it("rejects empty string", () => {
    expect(() => decimalToStroops("")).toThrow("Invalid amount");
  });

  it("rejects more than 7 decimal places", () => {
    expect(() => decimalToStroops("1.00000001")).toThrow("exceeds 7 decimal places");
  });

  it("rejects zero amount", () => {
    expect(() => decimalToStroops("0")).toThrow("must be positive");
  });

  it("rejects 0.0000000", () => {
    expect(() => decimalToStroops("0.0000000")).toThrow("must be positive");
  });

  it("handles large amounts without overflow", () => {
    expect(decimalToStroops("1000000")).toBe(10_000_000_000_000n);
  });

  it("handles amount with leading zero in decimal (0.5)", () => {
    expect(decimalToStroops("0.5")).toBe(5_000_000n);
  });
});
