import { describe, it, expect } from "vitest";
import { isTestnet, isMainnet, STELLAR_RPC_URL, VERIFIER_CONTRACT_ID, VAULT_WASM_HASH, MLDSA_CONTEXT } from "@/lib/config";

describe("config", () => {
  it("defaults to testnet", () => {
    expect(isTestnet()).toBe(true);
    expect(isMainnet()).toBe(false);
  });

  it("has valid RPC URL", () => {
    expect(STELLAR_RPC_URL).toContain("soroban");
  });

  it("has valid verifier contract ID", () => {
    expect(VERIFIER_CONTRACT_ID).toMatch(/^C[A-Z2-7]{55}$/);
  });

  it("has valid WASM hash (64 hex chars)", () => {
    expect(VAULT_WASM_HASH).toMatch(/^[a-f0-9]{64}$/);
  });

  it("has ML-DSA context string", () => {
    expect(MLDSA_CONTEXT).toBe("latticekeep-mldsa-v1");
  });
});
