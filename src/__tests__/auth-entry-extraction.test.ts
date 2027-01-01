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

function makeAuthEntry(
  credentialType: "v1" | "v2" | "source",
): xdr.SorobanAuthorizationEntry {
  const invocation = makeDummyInvocation();

  if (credentialType === "source") {
    return new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: invocation,
    });
  }

  const addrCreds = new xdr.SorobanAddressCredentials({
    address: new Address(Keypair.random().publicKey()).toScAddress(),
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

describe("extractVaultInvocation", () => {
  it("recognizes V1 address credentials", () => {
    const entry = makeAuthEntry("v1");
    const result = extractVaultInvocation([entry]);
    expect(result).toBeDefined();
    expect(result!.toXDR().length).toBeGreaterThan(0);
  });

  it("recognizes V2 address credentials", () => {
    const hasV2 =
      typeof xdr.SorobanCredentials.sorobanCredentialsAddressV2 === "function";
    if (!hasV2) return;

    const entry = makeAuthEntry("v2");
    const result = extractVaultInvocation([entry]);
    expect(result).toBeDefined();
    expect(result!.toXDR().length).toBeGreaterThan(0);
  });

  it("ignores source-account credentials", () => {
    const entry = makeAuthEntry("source");
    const result = extractVaultInvocation([entry]);
    expect(result).toBeUndefined();
  });

  it("returns the correct root invocation", () => {
    const entry = makeAuthEntry("v1");
    const result = extractVaultInvocation([entry]);
    expect(result).toBeDefined();

    const roundtrip = xdr.SorobanAuthorizationEntry.fromXDR(entry.toXDR());
    const expectedInvXdr = Buffer.from(roundtrip.rootInvocation.toXDR());
    const actualInvXdr = Buffer.from(result!.toXDR());
    expect(actualInvXdr).toEqual(expectedInvXdr);
  });

  it("returns undefined when no address-credential entries are present", () => {
    const sourceEntry = makeAuthEntry("source");
    const result = extractVaultInvocation([sourceEntry]);
    expect(result).toBeUndefined();
  });

  it("returns undefined for an empty array", () => {
    const result = extractVaultInvocation([]);
    expect(result).toBeUndefined();
  });

  it("finds address credentials among mixed entries", () => {
    const sourceEntry = makeAuthEntry("source");
    const addrEntry = makeAuthEntry("v1");
    const result = extractVaultInvocation([sourceEntry, addrEntry]);
    expect(result).toBeDefined();
  });
});
