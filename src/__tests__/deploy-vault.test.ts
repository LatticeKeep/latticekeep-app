import { describe, it, expect } from "vitest";
import { validateDeployParams } from "@/lib/deploy-vault";
import { SignerKind } from "@latticekeep/sdk";

describe("validateDeployParams", () => {
  const baseParams = {
    feePayerPublicKey: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7",
    initialSigners: [
      {
        publicKey: new Uint8Array(32),
        kind: SignerKind.Ed25519,
        role: 0 as const,
        name: "test",
      },
      {
        publicKey: new Uint8Array(2528),
        kind: SignerKind.MlDsa44,
        role: 0 as const,
        name: "pq",
      },
    ],
    authMode: {
      tag: "HybridRequired" as const,
      config: { minEd25519: 1, minMldsa: 1 },
    },
    timelockLedgers: 100,
    proposalGraceLedgers: 500,
    guardianConfig: {
      enabled: false,
      threshold: 0,
      delayLedgers: 0,
      guardians: [],
    },
    initialPolicies: [],
  };

  it("validates valid params with no errors", () => {
    const errors = validateDeployParams(baseParams);
    expect(errors).toHaveLength(0);
  });

  it("requires at least one signer", () => {
    const errors = validateDeployParams({
      ...baseParams,
      initialSigners: [],
    });
    expect(errors).toContain("At least one signer is required");
  });

  it("validates minimum Ed25519 signers for hybrid mode", () => {
    const errors = validateDeployParams({
      ...baseParams,
      initialSigners: [
        {
          publicKey: new Uint8Array(2528),
          kind: SignerKind.MlDsa44,
          role: 0 as const,
          name: "pq",
        },
      ],
      authMode: {
        tag: "HybridRequired",
        config: { minEd25519: 1, minMldsa: 1 },
      },
    });
    expect(errors.some((e) => e.includes("Ed25519"))).toBe(true);
  });

  it("validates timelock minimum", () => {
    const errors = validateDeployParams({
      ...baseParams,
      timelockLedgers: 0,
    });
    expect(errors).toContain("Timelock must be at least 1 ledger");
  });

  it("validates proposal grace minimum", () => {
    const errors = validateDeployParams({
      ...baseParams,
      proposalGraceLedgers: 5,
    });
    expect(errors).toContain("Proposal grace must be at least 10 ledgers");
  });

  it("validates guardian delay exceeds timelock", () => {
    const errors = validateDeployParams({
      ...baseParams,
      guardianConfig: {
        enabled: true,
        threshold: 1,
        delayLedgers: 50,
        guardians: [],
      },
    });
    expect(errors).toContain("Guardian delay must exceed timelock");
  });
});
