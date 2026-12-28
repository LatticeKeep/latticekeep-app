import { describe, it, expect, vi, beforeEach } from "vitest";

const mockExecute = vi.fn();

vi.mock("@/lib/db/index", () => ({
  getDb: () => ({
    execute: mockExecute,
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          orderBy: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoNothing: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([]),
        }),
        returning: vi.fn().mockResolvedValue([]),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([]),
        }),
      }),
    }),
  }),
}));

describe("checkRateLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows the first request (was_updated = true)", { timeout: 15000 }, async () => {
    mockExecute.mockResolvedValue({
      rows: [{ was_updated: "true", secs_remaining: "10" }],
    });

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 10);
    expect(result.allowed).toBe(true);
    expect(result.retryAfterSeconds).toBe(0);
  });

  it("rejects an immediate repeat (was_updated = false)", async () => {
    mockExecute.mockResolvedValue({
      rows: [{ was_updated: "false", secs_remaining: "9.5" }],
    });

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 10);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(10);
  });

  it("allows after cooldown expires (was_updated = true again)", async () => {
    mockExecute.mockResolvedValue({
      rows: [{ was_updated: "true", secs_remaining: "10" }],
    });

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 10);
    expect(result.allowed).toBe(true);
  });

  it("returns correct retry time when partially through cooldown", async () => {
    mockExecute.mockResolvedValue({
      rows: [{ was_updated: "false", secs_remaining: "3.2" }],
    });

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 10);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(4); // ceil(3.2)
  });

  it("fails closed on empty rows (unexpected DB response)", async () => {
    mockExecute.mockResolvedValue({ rows: [] });

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 10);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(1);
  });

  it("rejects request arriving milliseconds after first (sub-second)", async () => {
    mockExecute.mockResolvedValue({
      rows: [{ was_updated: "false", secs_remaining: "29.95" }],
    });

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 30);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(30);
  });

  it("fails closed on database error", async () => {
    mockExecute.mockRejectedValue(new Error("connection refused"));

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 10);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(1);
  });

  it("fails closed on unexpected was_updated value", async () => {
    mockExecute.mockResolvedValue({
      rows: [{ was_updated: "maybe", secs_remaining: "5" }],
    });

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 10);
    expect(result.allowed).toBe(false);
  });

  it("fails closed on NaN secs_remaining", async () => {
    mockExecute.mockResolvedValue({
      rows: [{ was_updated: "false", secs_remaining: "not-a-number" }],
    });

    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 10);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBe(1);
  });

  it("rejects zero cooldown", async () => {
    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", 0);
    expect(result.allowed).toBe(false);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it("rejects negative cooldown", async () => {
    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", -5);
    expect(result.allowed).toBe(false);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it("rejects NaN cooldown", async () => {
    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit("test-resource", "test-id", NaN);
    expect(result.allowed).toBe(false);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it("rejects Infinity cooldown", async () => {
    const { checkRateLimit } = await import("@/lib/db/queries");
    const result = await checkRateLimit(
      "test-resource",
      "test-id",
      Infinity,
    );
    expect(result.allowed).toBe(false);
    expect(mockExecute).not.toHaveBeenCalled();
  });
});
