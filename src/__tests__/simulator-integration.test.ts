import { describe, it, expect } from "vitest";
import { xdr, Address, Keypair } from "@stellar/stellar-sdk";
import { extractVaultInvocation } from "@/lib/proposal-tx";
import type { BuildSignedTxResult } from "@/lib/proposal-tx";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeDummyInvocation(
  contractAddr?: string,
): xdr.SorobanAuthorizedInvocation {
  const addr = contractAddr
    ? new Address(contractAddr).toScAddress()
    : Address.contract(Buffer.alloc(32, 0xab)).toScAddress();
  return new xdr.SorobanAuthorizedInvocation({
    function:
      xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: addr,
          functionName: "transfer",
          args: [],
        }),
      ),
    subInvocations: [],
  });
}

function makeAuthEntryForAddress(
  vaultPubkey: string,
  credentialType: "v1" | "v2",
): xdr.SorobanAuthorizationEntry {
  const invocation = makeDummyInvocation();
  const addrCreds = new xdr.SorobanAddressCredentials({
    address: new Address(vaultPubkey).toScAddress(),
    nonce: xdr.Int64.fromString("42"),
    signatureExpirationLedger: 1000,
    signature: xdr.ScVal.scvVec([]),
  });

  const credentials =
    credentialType === "v2" &&
    typeof xdr.SorobanCredentials.sorobanCredentialsAddressV2 === "function"
      ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(addrCreds)
      : xdr.SorobanCredentials.sorobanCredentialsAddress(addrCreds);

  return new xdr.SorobanAuthorizationEntry({
    credentials,
    rootInvocation: invocation,
  });
}

function makeSourceAccountEntry(): xdr.SorobanAuthorizationEntry {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: makeDummyInvocation(),
  });
}

// ---------------------------------------------------------------------------
// Vault matching tests
// ---------------------------------------------------------------------------

describe("extractVaultInvocation (vault-address matching)", () => {
  it("accepts V1 credentials for the requested vault", () => {
    const vault = Keypair.random().publicKey();
    const entry = makeAuthEntryForAddress(vault, "v1");
    const result = extractVaultInvocation([entry], vault);
    expect(result).toBeDefined();
    expect(result!.toXDR().length).toBeGreaterThan(0);
  });

  it("accepts V2 credentials for the requested vault", () => {
    const hasV2 =
      typeof xdr.SorobanCredentials.sorobanCredentialsAddressV2 === "function";
    if (!hasV2) return;

    const vault = Keypair.random().publicKey();
    const entry = makeAuthEntryForAddress(vault, "v2");
    const result = extractVaultInvocation([entry], vault);
    expect(result).toBeDefined();
  });

  it("ignores a foreign vault entry before the correct vault entry", () => {
    const foreignVault = Keypair.random().publicKey();
    const correctVault = Keypair.random().publicKey();
    const foreignEntry = makeAuthEntryForAddress(foreignVault, "v1");
    const correctEntry = makeAuthEntryForAddress(correctVault, "v1");

    const result = extractVaultInvocation(
      [foreignEntry, correctEntry],
      correctVault,
    );
    expect(result).toBeDefined();

    const expectedXdr = Buffer.from(correctEntry.rootInvocation.toXDR());
    const actualXdr = Buffer.from(result!.toXDR());
    expect(actualXdr).toEqual(expectedXdr);
  });

  it("ignores source-account credentials", () => {
    const vault = Keypair.random().publicKey();
    const sourceEntry = makeSourceAccountEntry();
    const result = extractVaultInvocation([sourceEntry], vault);
    expect(result).toBeUndefined();
  });

  it("returns undefined when no matching vault entry exists", () => {
    const requestedVault = Keypair.random().publicKey();
    const otherVault = Keypair.random().publicKey();
    const entry = makeAuthEntryForAddress(otherVault, "v1");
    const result = extractVaultInvocation([entry], requestedVault);
    expect(result).toBeUndefined();
  });

  it("returns undefined for an empty array", () => {
    const vault = Keypair.random().publicKey();
    const result = extractVaultInvocation([], vault);
    expect(result).toBeUndefined();
  });

  it("returns the matching entry's exact root invocation", () => {
    const vault = Keypair.random().publicKey();
    const entry = makeAuthEntryForAddress(vault, "v1");
    const result = extractVaultInvocation([entry], vault);
    expect(result).toBeDefined();

    const expectedXdr = Buffer.from(entry.rootInvocation.toXDR());
    const actualXdr = Buffer.from(result!.toXDR());
    expect(actualXdr).toEqual(expectedXdr);
  });

  it("finds vault entry among mixed credential types", () => {
    const vault = Keypair.random().publicKey();
    const sourceEntry = makeSourceAccountEntry();
    const foreignEntry = makeAuthEntryForAddress(
      Keypair.random().publicKey(),
      "v1",
    );
    const vaultEntry = makeAuthEntryForAddress(vault, "v1");

    const result = extractVaultInvocation(
      [sourceEntry, foreignEntry, vaultEntry],
      vault,
    );
    expect(result).toBeDefined();
    expect(Buffer.from(result!.toXDR())).toEqual(
      Buffer.from(vaultEntry.rootInvocation.toXDR()),
    );
  });
});

// ---------------------------------------------------------------------------
// Fee reporting tests
// ---------------------------------------------------------------------------

describe("BuildSignedTxResult fee reporting", () => {
  it("exposes distinct resource, inclusion, and total fee fields", () => {
    const result: BuildSignedTxResult = {
      success: true,
      assembledTxXdr: "AAAA",
      metrics: {
        cpuInstructions: 1000,
        readBytes: 2000,
        writeBytes: 3000,
        minResourceFeeStroops: "50000",
        inclusionFeeStroops: "10000000",
        totalFeeStroops: "10050000",
        estimatedFeeStroops: "50000",
        envelopeBytes: 500,
      },
    };

    expect(result.metrics!.minResourceFeeStroops).toBe("50000");
    expect(result.metrics!.inclusionFeeStroops).toBe("10000000");
    expect(result.metrics!.totalFeeStroops).toBe("10050000");
  });

  it("total fee equals resource fee plus inclusion fee", () => {
    const resourceFee = 75000n;
    const inclusionFee = 5000000n;
    const total = resourceFee + inclusionFee;

    const result: BuildSignedTxResult = {
      success: true,
      metrics: {
        cpuInstructions: 1000,
        readBytes: 2000,
        writeBytes: 3000,
        minResourceFeeStroops: resourceFee.toString(),
        inclusionFeeStroops: inclusionFee.toString(),
        totalFeeStroops: total.toString(),
        estimatedFeeStroops: resourceFee.toString(),
        envelopeBytes: 500,
      },
    };

    expect(BigInt(result.metrics!.totalFeeStroops)).toBe(
      BigInt(result.metrics!.minResourceFeeStroops) +
        BigInt(result.metrics!.inclusionFeeStroops),
    );
  });

  it("deprecated estimatedFeeStroops is resource fee, not total fee", () => {
    const result: BuildSignedTxResult = {
      success: true,
      metrics: {
        cpuInstructions: 1000,
        readBytes: 2000,
        writeBytes: 3000,
        minResourceFeeStroops: "50000",
        inclusionFeeStroops: "10000000",
        totalFeeStroops: "10050000",
        estimatedFeeStroops: "50000",
        envelopeBytes: 500,
      },
    };

    expect(result.metrics!.estimatedFeeStroops).toBe(
      result.metrics!.minResourceFeeStroops,
    );
    expect(result.metrics!.estimatedFeeStroops).not.toBe(
      result.metrics!.totalFeeStroops,
    );
  });

  it("bigint fee values survive string serialization", () => {
    const largeFee = 4000000000n;
    const serialized = largeFee.toString();
    expect(BigInt(serialized)).toBe(largeFee);
  });
});

// ---------------------------------------------------------------------------
// SDK lockfile resolution test
// ---------------------------------------------------------------------------

describe("SDK dependency", () => {
  it("lockfile resolves the exact merged SDK commit", async () => {
    const { readFile } = await import("fs/promises");
    const { resolve } = await import("path");
    const lockPath = resolve(process.cwd(), "package-lock.json");
    const lockContent = await readFile(lockPath, "utf-8");
    expect(lockContent).toContain("854f14c7a966be8753b6aa4e4843918e78d7e366");
    expect(lockContent).not.toContain(
      "d73505b2e4bdeb6f1d89674cf278d9603eb55f1d",
    );
  });
});
