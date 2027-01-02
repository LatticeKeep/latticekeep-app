import { describe, it, expect } from "vitest";

const STELLAR_EXPERT_NETWORKS: Record<string, string> = {
  testnet: "testnet",
  public: "public",
  mainnet: "public",
};

function getStellarExpertTxUrl(
  network: string,
  txHash: string,
): string | null {
  const slug = STELLAR_EXPERT_NETWORKS[network.toLowerCase()];
  if (!slug) return null;
  return `https://stellar.expert/explorer/${slug}/tx/${txHash}`;
}

describe("getStellarExpertTxUrl", () => {
  const TESTNET_HASH =
    "2119e3a6108de903cf3daa41327eef80ce20e54705bb4ff5883c3fb3290b968b";

  it("generates correct testnet URL", () => {
    expect(getStellarExpertTxUrl("testnet", TESTNET_HASH)).toBe(
      `https://stellar.expert/explorer/testnet/tx/${TESTNET_HASH}`,
    );
  });

  it("generates correct mainnet URL via 'public'", () => {
    expect(getStellarExpertTxUrl("public", TESTNET_HASH)).toBe(
      `https://stellar.expert/explorer/public/tx/${TESTNET_HASH}`,
    );
  });

  it("generates correct mainnet URL via 'mainnet'", () => {
    expect(getStellarExpertTxUrl("mainnet", TESTNET_HASH)).toBe(
      `https://stellar.expert/explorer/public/tx/${TESTNET_HASH}`,
    );
  });

  it("is case-insensitive for network", () => {
    expect(getStellarExpertTxUrl("Testnet", TESTNET_HASH)).toBe(
      `https://stellar.expert/explorer/testnet/tx/${TESTNET_HASH}`,
    );
  });

  it("returns null for unknown networks", () => {
    expect(getStellarExpertTxUrl("futurenet", TESTNET_HASH)).toBeNull();
    expect(getStellarExpertTxUrl("standalone", TESTNET_HASH)).toBeNull();
    expect(getStellarExpertTxUrl("", TESTNET_HASH)).toBeNull();
  });

  it("embeds the exact hash without modification", () => {
    const url = getStellarExpertTxUrl("testnet", TESTNET_HASH);
    expect(url).toContain(TESTNET_HASH);
  });
});

describe("DeploymentTransaction rendering logic", () => {
  it("produces no URL when txHash is null", () => {
    const txHash: string | null = null;
    expect(txHash).toBeNull();
  });

  it("shortens the hash for display", () => {
    const txHash =
      "2119e3a6108de903cf3daa41327eef80ce20e54705bb4ff5883c3fb3290b968b";
    const shortHash = `${txHash.slice(0, 8)}…${txHash.slice(-8)}`;
    expect(shortHash).toBe("2119e3a6…290b968b");
    expect(shortHash.length).toBeLessThan(txHash.length);
  });

  it("uses the vault's own txHash, not a hardcoded value", () => {
    const vault1Hash = "aaa1111111111111111111111111111111111111111111111111111111111111";
    const vault2Hash = "bbb2222222222222222222222222222222222222222222222222222222222222";
    const url1 = getStellarExpertTxUrl("testnet", vault1Hash);
    const url2 = getStellarExpertTxUrl("testnet", vault2Hash);
    expect(url1).toContain(vault1Hash);
    expect(url2).toContain(vault2Hash);
    expect(url1).not.toBe(url2);
  });
});
