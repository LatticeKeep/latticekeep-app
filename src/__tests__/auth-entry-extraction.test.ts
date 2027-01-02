import { describe, it, expect } from "vitest";
import { xdr, Address, Keypair } from "@stellar/stellar-sdk";
import { extractVaultInvocation } from "@/lib/proposal-tx";

function makeDummyInvocation(): xdr.SorobanAuthorizedInvocation {
  const contractFn = new xdr.InvokeContractArgs({
    contractAddress: Address.contract(Buffer.alloc(32, 0xab)).toScAddress(),
    functionName: "transfer",
    args: [],
  });
  return new xdr.SorobanAuthorizedInvocation({
    function:
      xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        contractFn,
      ),
    subInvocations: [],
  });
}

function makeAuthEntryForVault(
  vaultPubkey: string,
  credentialType: "v1" | "v2",
): xdr.SorobanAuthorizationEntry {
  const invocation = makeDummyInvocation();
  const addrCreds = new xdr.SorobanAddressCredentials({
    address: new Address(vaultPubkey).toScAddress(),
    nonce: xdr.Int64.fromString("12345"),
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

function makeSourceEntry(): xdr.SorobanAuthorizationEntry {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: makeDummyInvocation(),
  });
}

describe("extractVaultInvocation", () => {
  it("recognizes V1 address credentials for the requested vault", () => {
    const vault = Keypair.random().publicKey();
    const entry = makeAuthEntryForVault(vault, "v1");
    const result = extractVaultInvocation([entry], vault);
    expect(result).toBeDefined();
    expect(result!.toXDR().length).toBeGreaterThan(0);
  });

  it("recognizes V2 address credentials for the requested vault", () => {
    const hasV2 =
      typeof xdr.SorobanCredentials.sorobanCredentialsAddressV2 === "function";
    if (!hasV2) return;

    const vault = Keypair.random().publicKey();
    const entry = makeAuthEntryForVault(vault, "v2");
    const result = extractVaultInvocation([entry], vault);
    expect(result).toBeDefined();
    expect(result!.toXDR().length).toBeGreaterThan(0);
  });

  it("ignores source-account credentials", () => {
    const vault = Keypair.random().publicKey();
    const entry = makeSourceEntry();
    const result = extractVaultInvocation([entry], vault);
    expect(result).toBeUndefined();
  });

  it("returns the correct root invocation", () => {
    const vault = Keypair.random().publicKey();
    const entry = makeAuthEntryForVault(vault, "v1");
    const result = extractVaultInvocation([entry], vault);
    expect(result).toBeDefined();

    const roundtrip = xdr.SorobanAuthorizationEntry.fromXDR(entry.toXDR());
    const expectedInvXdr = Buffer.from(roundtrip.rootInvocation.toXDR());
    const actualInvXdr = Buffer.from(result!.toXDR());
    expect(actualInvXdr).toEqual(expectedInvXdr);
  });

  it("returns undefined when no address-credential entries match the vault", () => {
    const vault = Keypair.random().publicKey();
    const otherVault = Keypair.random().publicKey();
    const entry = makeAuthEntryForVault(otherVault, "v1");
    const result = extractVaultInvocation([entry], vault);
    expect(result).toBeUndefined();
  });

  it("returns undefined for an empty array", () => {
    const vault = Keypair.random().publicKey();
    const result = extractVaultInvocation([], vault);
    expect(result).toBeUndefined();
  });

  it("finds the correct vault entry among mixed entries", () => {
    const vault = Keypair.random().publicKey();
    const sourceEntry = makeSourceEntry();
    const otherEntry = makeAuthEntryForVault(
      Keypair.random().publicKey(),
      "v1",
    );
    const vaultEntry = makeAuthEntryForVault(vault, "v1");
    const result = extractVaultInvocation(
      [sourceEntry, otherEntry, vaultEntry],
      vault,
    );
    expect(result).toBeDefined();
    expect(Buffer.from(result!.toXDR())).toEqual(
      Buffer.from(vaultEntry.rootInvocation.toXDR()),
    );
  });
});
