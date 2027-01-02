import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  xdr,
  Keypair,
  Address,
  Operation,
  SorobanDataBuilder,
} from "@stellar/stellar-sdk";
import type { rpc } from "@stellar/stellar-sdk";

// ---------------------------------------------------------------------------
// Module mocks — must be declared before importing the module under test
// ---------------------------------------------------------------------------

const mockGetAccount = vi.fn();
const mockSimulateTransaction = vi.fn();
const mockGetLatestLedger = vi.fn();

const mockBuildTransferOperation = vi.fn();

vi.mock("@/lib/stellar", () => ({
  getRpcServer: () => ({
    getAccount: mockGetAccount,
    simulateTransaction: mockSimulateTransaction,
    getLatestLedger: mockGetLatestLedger,
  }),
  getVaultClient: () => ({
    buildTransferOperation: mockBuildTransferOperation,
  }),
}));

const mockSimulateHybridTransaction = vi.fn();

vi.mock("@latticekeep/sdk", async (importOriginal) => {
  const original = await importOriginal<typeof import("@latticekeep/sdk")>();
  return {
    ...original,
    simulateHybridTransaction: (...args: unknown[]) =>
      mockSimulateHybridTransaction(...args),
  };
});

import {
  prepareProposalAuthData,
  buildSignedOrSimulatedProposalTx,
} from "@/lib/proposal-tx";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeVaultAddress(): string {
  return Keypair.random().publicKey();
}

function makeInvokeContractArgs(contractAddr: string): xdr.InvokeContractArgs {
  return new xdr.InvokeContractArgs({
    contractAddress: new Address(contractAddr).toScAddress(),
    functionName: "execute",
    args: [],
  });
}

function makeRootInvocation(
  contractAddr: string,
): xdr.SorobanAuthorizedInvocation {
  return new xdr.SorobanAuthorizedInvocation({
    function:
      xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        makeInvokeContractArgs(contractAddr),
      ),
    subInvocations: [],
  });
}

function makeVaultAuthEntry(
  vaultPubkey: string,
  credType: "v1" | "v2" = "v1",
): xdr.SorobanAuthorizationEntry {
  const addrCreds = new xdr.SorobanAddressCredentials({
    address: new Address(vaultPubkey).toScAddress(),
    nonce: xdr.Int64.fromString("42"),
    signatureExpirationLedger: 1000,
    signature: xdr.ScVal.scvVoid(),
  });

  const credentials =
    credType === "v2" &&
    typeof xdr.SorobanCredentials.sorobanCredentialsAddressV2 === "function"
      ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(addrCreds)
      : xdr.SorobanCredentials.sorobanCredentialsAddress(addrCreds);

  return new xdr.SorobanAuthorizationEntry({
    credentials,
    rootInvocation: makeRootInvocation(vaultPubkey),
  });
}

function makeSourceAccountEntry(): xdr.SorobanAuthorizationEntry {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: makeRootInvocation(Keypair.random().publicKey()),
  });
}

function makeOperation(contractAddr: string): xdr.Operation {
  return Operation.invokeHostFunction({
    func: xdr.HostFunction.hostFunctionTypeInvokeContract(
      makeInvokeContractArgs(contractAddr),
    ),
    auth: [],
  });
}

function setupBaseMocks(vaultAddr: string): void {
  mockGetAccount.mockResolvedValue({
    sequenceNumber: () => "100",
  });
  mockGetLatestLedger.mockResolvedValue({
    id: "1",
    protocolVersion: 30,
    sequence: 500,
  });
  mockBuildTransferOperation.mockReturnValue(makeOperation(vaultAddr));
}

// ---------------------------------------------------------------------------
// prepareProposalAuthData tests
// ---------------------------------------------------------------------------

describe("prepareProposalAuthData", () => {
  const feePayerKey = Keypair.random().publicKey();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts auth from a successful simulation with result.auth", async () => {
    const vaultAddr = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    const vaultEntry = makeVaultAuthEntry(vaultAddr);

    mockSimulateTransaction.mockResolvedValue({
      id: "1",
      _parsed: true,
      latestLedger: 500,
      minResourceFee: "50000",
      transactionData: new SorobanDataBuilder().setResources(1000, 2000, 3000),
      result: {
        auth: [vaultEntry],
        retval: xdr.ScVal.scvVoid(),
      },
      cost: { cpuInsns: "1000", memBytes: "0" },
      events: [],
    } as unknown as rpc.Api.SimulateTransactionSuccessResponse);

    const result = await prepareProposalAuthData({
      vaultId: vaultAddr,
      kind: "transfer",
      payloadJson: {
        destination: Keypair.random().publicKey(),
        asset: "native",
        amount: "10",
      },
      feePayerPublicKey: feePayerKey,
    });

    expect(result.authEntryXdr).toBeTruthy();
    expect(result.authEntryXdr.length).toBeGreaterThan(0);
    // Verify it's valid base64 XDR
    const decoded = xdr.SorobanAuthorizationEntry.fromXDR(
      result.authEntryXdr,
      "base64",
    );
    expect(decoded).toBeDefined();

    expect(result.payloadHashHex).toMatch(/^[0-9a-f]{64}$/);
    expect(result.nonce).toBeTruthy();
    expect(BigInt(result.nonce)).toBeGreaterThanOrEqual(0n);
    expect(result.expirationLedger).toBe(500 + 17_280);
  });

  it("rejects when simulation returns an error response", async () => {
    const vaultAddr = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    mockSimulateTransaction.mockResolvedValue({
      id: "1",
      _parsed: true,
      latestLedger: 500,
      error: "HostError: Error(Contract, #100) — unauthorized",
    } as unknown as rpc.Api.SimulateTransactionErrorResponse);

    await expect(
      prepareProposalAuthData({
        vaultId: vaultAddr,
        kind: "transfer",
        payloadJson: {
          destination: Keypair.random().publicKey(),
          asset: "native",
          amount: "10",
        },
        feePayerPublicKey: feePayerKey,
      }),
    ).rejects.toThrow(/Simulation failed/);
  });

  it("rejects when simulation succeeds but returns no auth entries", async () => {
    const vaultAddr = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    mockSimulateTransaction.mockResolvedValue({
      id: "1",
      _parsed: true,
      latestLedger: 500,
      minResourceFee: "50000",
      transactionData: new SorobanDataBuilder().setResources(1000, 2000, 3000),
      result: {
        auth: [],
        retval: xdr.ScVal.scvVoid(),
      },
      cost: { cpuInsns: "1000", memBytes: "0" },
      events: [],
    } as unknown as rpc.Api.SimulateTransactionSuccessResponse);

    await expect(
      prepareProposalAuthData({
        vaultId: vaultAddr,
        kind: "transfer",
        payloadJson: {
          destination: Keypair.random().publicKey(),
          asset: "native",
          amount: "10",
        },
        feePayerPublicKey: feePayerKey,
      }),
    ).rejects.toThrow(/returned no authorization entries/);
  });

  it("rejects when auth entries exist but none match the vault", async () => {
    const vaultAddr = makeVaultAddress();
    const foreignVault = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    mockSimulateTransaction.mockResolvedValue({
      id: "1",
      _parsed: true,
      latestLedger: 500,
      minResourceFee: "50000",
      transactionData: new SorobanDataBuilder().setResources(1000, 2000, 3000),
      result: {
        auth: [makeVaultAuthEntry(foreignVault)],
        retval: xdr.ScVal.scvVoid(),
      },
      cost: { cpuInsns: "1000", memBytes: "0" },
      events: [],
    } as unknown as rpc.Api.SimulateTransactionSuccessResponse);

    await expect(
      prepareProposalAuthData({
        vaultId: vaultAddr,
        kind: "transfer",
        payloadJson: {
          destination: Keypair.random().publicKey(),
          asset: "native",
          amount: "10",
        },
        feePayerPublicKey: feePayerKey,
      }),
    ).rejects.toThrow(/did not return an address-credential/);
  });

  it("selects correct vault among source-account, foreign, and matching entries", async () => {
    const vaultAddr = makeVaultAddress();
    const foreignVault = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    mockSimulateTransaction.mockResolvedValue({
      id: "1",
      _parsed: true,
      latestLedger: 500,
      minResourceFee: "50000",
      transactionData: new SorobanDataBuilder().setResources(1000, 2000, 3000),
      result: {
        auth: [
          makeSourceAccountEntry(),
          makeVaultAuthEntry(foreignVault),
          makeVaultAuthEntry(vaultAddr),
        ],
        retval: xdr.ScVal.scvVoid(),
      },
      cost: { cpuInsns: "1000", memBytes: "0" },
      events: [],
    } as unknown as rpc.Api.SimulateTransactionSuccessResponse);

    const result = await prepareProposalAuthData({
      vaultId: vaultAddr,
      kind: "transfer",
      payloadJson: {
        destination: Keypair.random().publicKey(),
        asset: "native",
        amount: "10",
      },
      feePayerPublicKey: feePayerKey,
    });

    expect(result.authEntryXdr).toBeTruthy();
    const decoded = xdr.SorobanAuthorizationEntry.fromXDR(
      result.authEntryXdr,
      "base64",
    );
    const creds = decoded.credentials;
    const credType = creds.type as string;
    expect(
      credType === "sorobanCredentialsAddress" ||
        credType === "sorobanCredentialsAddressV2",
    ).toBe(true);
  });

  it("handles auth entries provided as base64 strings", async () => {
    const vaultAddr = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    const vaultEntry = makeVaultAuthEntry(vaultAddr);
    const entryBase64 = vaultEntry.toXDR("base64");

    mockSimulateTransaction.mockResolvedValue({
      id: "1",
      _parsed: true,
      latestLedger: 500,
      minResourceFee: "50000",
      transactionData: new SorobanDataBuilder().setResources(1000, 2000, 3000),
      result: {
        auth: [entryBase64],
        retval: xdr.ScVal.scvVoid(),
      },
      cost: { cpuInsns: "1000", memBytes: "0" },
      events: [],
    } as unknown as rpc.Api.SimulateTransactionSuccessResponse);

    const result = await prepareProposalAuthData({
      vaultId: vaultAddr,
      kind: "transfer",
      payloadJson: {
        destination: Keypair.random().publicKey(),
        asset: "native",
        amount: "10",
      },
      feePayerPublicKey: feePayerKey,
    });

    expect(result.authEntryXdr).toBeTruthy();
    expect(result.payloadHashHex).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ---------------------------------------------------------------------------
// buildSignedOrSimulatedProposalTx fee mapping tests
// ---------------------------------------------------------------------------

describe("buildSignedOrSimulatedProposalTx fee mapping", () => {
  const feePayerKey = Keypair.random().publicKey();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps SDK simulation metrics to BuildSignedTxResult with correct fee breakdown", async () => {
    const vaultAddr = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    const resourceFee = 75_000n;
    const inclusionFee = 10_000_000n;
    const totalFee = 10_075_000n;

    mockSimulateHybridTransaction.mockResolvedValue({
      transaction: {
        toXDR: () => "mock-xdr",
      },
      metrics: {
        cpuInstructions: 5000,
        readBytes: 6000,
        writeBytes: 7000,
        minResourceFeeStroops: resourceFee,
        inclusionFeeStroops: inclusionFee,
        totalFeeStroops: totalFee,
        estimatedFeeStroops: resourceFee,
        envelopeBytes: 1234,
        events: [],
        parsedError: undefined,
      },
      authEntries: [],
      authChecksEnforced: false,
    });

    const result = await buildSignedOrSimulatedProposalTx({
      proposal: {
        vaultId: vaultAddr,
        kind: "transfer",
        payloadJson: {
          destination: Keypair.random().publicKey(),
          asset: "native",
          amount: "10",
        },
        authEntryXdr: "AAAA",
        nonce: "42",
        expirationLedger: 1000,
      },
      signatures: [],
      feePayerPublicKey: feePayerKey,
      useDummyPass: true,
      dummySignerDescriptors: [
        {
          signerId: new Uint8Array(32).fill(0x01),
          kind: 0, // Ed25519
        },
      ],
    });

    expect(result.success).toBe(true);
    expect(result.metrics).toBeDefined();
    const m = result.metrics!;

    expect(m.minResourceFeeStroops).toBe("75000");
    expect(m.inclusionFeeStroops).toBe("10000000");
    expect(m.totalFeeStroops).toBe("10075000");

    expect(BigInt(m.totalFeeStroops)).toBe(
      BigInt(m.minResourceFeeStroops) + BigInt(m.inclusionFeeStroops),
    );
  });

  it("deprecated estimatedFeeStroops equals resource fee, not total", async () => {
    const vaultAddr = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    mockSimulateHybridTransaction.mockResolvedValue({
      transaction: { toXDR: () => "mock-xdr" },
      metrics: {
        cpuInstructions: 1000,
        readBytes: 2000,
        writeBytes: 3000,
        minResourceFeeStroops: 50_000n,
        inclusionFeeStroops: 10_000_000n,
        totalFeeStroops: 10_050_000n,
        estimatedFeeStroops: 50_000n,
        envelopeBytes: 500,
        events: [],
        parsedError: undefined,
      },
      authEntries: [],
      authChecksEnforced: false,
    });

    const result = await buildSignedOrSimulatedProposalTx({
      proposal: {
        vaultId: vaultAddr,
        kind: "transfer",
        payloadJson: {
          destination: Keypair.random().publicKey(),
          asset: "native",
          amount: "10",
        },
        authEntryXdr: "AAAA",
        nonce: "42",
        expirationLedger: 1000,
      },
      signatures: [],
      feePayerPublicKey: feePayerKey,
      useDummyPass: true,
      dummySignerDescriptors: [
        { signerId: new Uint8Array(32).fill(0x01), kind: 0 },
      ],
    });

    expect(result.metrics!.estimatedFeeStroops).toBe("50000");
    expect(result.metrics!.estimatedFeeStroops).toBe(
      result.metrics!.minResourceFeeStroops,
    );
    expect(result.metrics!.estimatedFeeStroops).not.toBe(
      result.metrics!.totalFeeStroops,
    );
  });

  it("large BigInt fees serialize without precision loss", async () => {
    const vaultAddr = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    const largeResourceFee = 4_000_000_000n;
    const inclusionFee = 100n;
    const totalFee = 4_000_000_100n;

    mockSimulateHybridTransaction.mockResolvedValue({
      transaction: { toXDR: () => "mock-xdr" },
      metrics: {
        cpuInstructions: 1000,
        readBytes: 2000,
        writeBytes: 3000,
        minResourceFeeStroops: largeResourceFee,
        inclusionFeeStroops: inclusionFee,
        totalFeeStroops: totalFee,
        estimatedFeeStroops: largeResourceFee,
        envelopeBytes: 500,
        events: [],
        parsedError: undefined,
      },
      authEntries: [],
      authChecksEnforced: false,
    });

    const result = await buildSignedOrSimulatedProposalTx({
      proposal: {
        vaultId: vaultAddr,
        kind: "transfer",
        payloadJson: {
          destination: Keypair.random().publicKey(),
          asset: "native",
          amount: "10",
        },
        authEntryXdr: "AAAA",
        nonce: "42",
        expirationLedger: 1000,
      },
      signatures: [],
      feePayerPublicKey: feePayerKey,
      useDummyPass: true,
      dummySignerDescriptors: [
        { signerId: new Uint8Array(32).fill(0x01), kind: 0 },
      ],
    });

    expect(BigInt(result.metrics!.minResourceFeeStroops)).toBe(
      largeResourceFee,
    );
    expect(BigInt(result.metrics!.totalFeeStroops)).toBe(totalFee);
    expect(BigInt(result.metrics!.totalFeeStroops)).toBe(
      BigInt(result.metrics!.minResourceFeeStroops) +
        BigInt(result.metrics!.inclusionFeeStroops),
    );
  });

  it("simulation error returns vaultError with meaningful message", async () => {
    const vaultAddr = makeVaultAddress();
    setupBaseMocks(vaultAddr);

    const simError = new Error(
      "Simulation failed: Error(Contract, #3) — authorization failed",
    );
    mockSimulateHybridTransaction.mockRejectedValue(simError);

    const result = await buildSignedOrSimulatedProposalTx({
      proposal: {
        vaultId: vaultAddr,
        kind: "transfer",
        payloadJson: {
          destination: Keypair.random().publicKey(),
          asset: "native",
          amount: "10",
        },
        authEntryXdr: "AAAA",
        nonce: "42",
        expirationLedger: 1000,
      },
      signatures: [],
      feePayerPublicKey: feePayerKey,
      useDummyPass: true,
      dummySignerDescriptors: [
        { signerId: new Uint8Array(32).fill(0x01), kind: 0 },
      ],
    });

    expect(result.success).toBe(false);
    expect(result.vaultError).toBeDefined();
    expect(result.vaultError!.message).toContain("authorization failed");
  });
});
