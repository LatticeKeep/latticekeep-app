import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockListVaults = vi.fn();
const mockSyncVaultEvents = vi.fn();
const mockIsDatabaseConfigured = vi.fn();

vi.mock("@/lib/db/queries", () => ({
  listVaults: (...args: unknown[]) => mockListVaults(...args),
}));

vi.mock("@/lib/sync-events", () => ({
  syncVaultEvents: (...args: unknown[]) => mockSyncVaultEvents(...args),
}));

vi.mock("@/lib/db", () => ({
  isDatabaseConfigured: () => mockIsDatabaseConfigured(),
}));

import { GET } from "@/app/api/cron/sync/route";

function makeRequest(headers: Record<string, string> = {}): Request {
  return new Request("https://example.com/api/cron/sync", {
    method: "GET",
    headers,
  });
}

describe("GET /api/cron/sync authentication", () => {
  const REAL_SECRET = "test-cron-secret-value";
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("CRON_SECRET validation (fail closed)", () => {
    it("returns 503 when CRON_SECRET is missing", async () => {
      delete process.env["CRON_SECRET"];
      const res = await GET(
        makeRequest({ authorization: "Bearer undefined" }),
      );
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.error).toBe("Server configuration error");
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });

    it("returns 503 when CRON_SECRET is empty string", async () => {
      process.env["CRON_SECRET"] = "";
      const res = await GET(makeRequest({ authorization: "Bearer " }));
      expect(res.status).toBe(503);
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });

    it("returns 503 when CRON_SECRET is whitespace only", async () => {
      process.env["CRON_SECRET"] = "   \t\n  ";
      const res = await GET(makeRequest({ authorization: "Bearer    \t\n  " }));
      expect(res.status).toBe(503);
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });
  });

  describe("Authorization header validation", () => {
    beforeEach(() => {
      process.env["CRON_SECRET"] = REAL_SECRET;
    });

    it("returns 401 when Authorization header is missing", async () => {
      const res = await GET(makeRequest());
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe("Unauthorized");
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });

    it("returns 401 for 'Bearer undefined' when secret is set", async () => {
      const res = await GET(
        makeRequest({ authorization: "Bearer undefined" }),
      );
      expect(res.status).toBe(401);
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });

    it("returns 401 when token is incorrect", async () => {
      const res = await GET(
        makeRequest({ authorization: "Bearer wrong-token" }),
      );
      expect(res.status).toBe(401);
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });

    it("returns 401 when Authorization header lacks Bearer prefix", async () => {
      const res = await GET(
        makeRequest({ authorization: REAL_SECRET }),
      );
      expect(res.status).toBe(401);
      expect(mockListVaults).not.toHaveBeenCalled();
    });

    it("returns 401 for 'Bearer undefined' when CRON_SECRET is unset", async () => {
      delete process.env["CRON_SECRET"];
      const res = await GET(
        makeRequest({ authorization: "Bearer undefined" }),
      );
      expect(res.status).toBe(503);
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });
  });

  describe("successful authentication", () => {
    beforeEach(() => {
      process.env["CRON_SECRET"] = REAL_SECRET;
      mockIsDatabaseConfigured.mockReturnValue(true);
      mockListVaults.mockResolvedValue([
        { contractId: "CABC123" },
      ]);
      mockSyncVaultEvents.mockResolvedValue({
        vaultId: "CABC123",
        events: 2,
      });
    });

    it("allows request with correct Bearer token and syncs vaults", async () => {
      const res = await GET(
        makeRequest({ authorization: `Bearer ${REAL_SECRET}` }),
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.synced).toBe(1);
      expect(body.results).toHaveLength(1);
      expect(mockListVaults).toHaveBeenCalledOnce();
      expect(mockSyncVaultEvents).toHaveBeenCalledWith("CABC123");
    });
  });

  describe("no sync before authentication", () => {
    it("never calls listVaults on 503 (missing secret)", async () => {
      delete process.env["CRON_SECRET"];
      await GET(makeRequest({ authorization: "Bearer anything" }));
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });

    it("never calls listVaults on 401 (bad token)", async () => {
      process.env["CRON_SECRET"] = REAL_SECRET;
      await GET(makeRequest({ authorization: "Bearer bad" }));
      expect(mockListVaults).not.toHaveBeenCalled();
      expect(mockSyncVaultEvents).not.toHaveBeenCalled();
    });
  });
});
