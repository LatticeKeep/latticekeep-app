import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockCreateRpcServer = vi.fn().mockReturnValue({});

vi.mock("@latticekeep/sdk", async (importOriginal) => {
  const original = await importOriginal<typeof import("@latticekeep/sdk")>();
  return {
    ...original,
    createRpcServer: (...args: unknown[]) => mockCreateRpcServer(...args),
  };
});

describe("testnet configuration enforcement", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    mockCreateRpcServer.mockClear();
    mockCreateRpcServer.mockReturnValue({});
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("accepts the standard Testnet passphrase", { timeout: 15000 }, async () => {
    process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] =
      "Test SDF Network ; September 2015";
    const { getRpcServer } = await import("@/lib/stellar");
    expect(() => getRpcServer()).not.toThrow();
    expect(mockCreateRpcServer).toHaveBeenCalledWith(
      expect.objectContaining({
        networkPassphrase: "Test SDF Network ; September 2015",
        allowMainnet: false,
      }),
    );
  });

  it("rejects a Mainnet passphrase", async () => {
    process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] =
      "Public Global Stellar Network ; September 2015";
    const { getRpcServer } = await import("@/lib/stellar");
    expect(() => getRpcServer()).toThrow(/Mainnet/);
    expect(mockCreateRpcServer).not.toHaveBeenCalled();
  });

  it("rejects an unsupported passphrase", async () => {
    process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] =
      "My Custom Network ; December 2024";
    const { getRpcServer } = await import("@/lib/stellar");
    expect(() => getRpcServer()).toThrow(/Unsupported network passphrase/);
    expect(mockCreateRpcServer).not.toHaveBeenCalled();
  });

  it("passes networkPassphrase to createRpcServer", async () => {
    process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] =
      "Test SDF Network ; September 2015";
    const { getRpcServer } = await import("@/lib/stellar");
    getRpcServer();
    expect(mockCreateRpcServer).toHaveBeenCalledWith({
      rpcUrl: expect.any(String),
      networkPassphrase: "Test SDF Network ; September 2015",
      allowMainnet: false,
    });
  });

  it("rejects a known Mainnet RPC URL with Testnet passphrase", async () => {
    process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] =
      "Test SDF Network ; September 2015";
    process.env["NEXT_PUBLIC_STELLAR_RPC_URL"] =
      "https://soroban.stellar.org";
    const { getRpcServer } = await import("@/lib/stellar");
    expect(() => getRpcServer()).toThrow(/Mainnet endpoint/);
    expect(mockCreateRpcServer).not.toHaveBeenCalled();
  });

  it("rejects RPC URL containing 'mainnet' in hostname", async () => {
    process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] =
      "Test SDF Network ; September 2015";
    process.env["NEXT_PUBLIC_STELLAR_RPC_URL"] =
      "https://mainnet.custom-rpc.example.com";
    const { getRpcServer } = await import("@/lib/stellar");
    expect(() => getRpcServer()).toThrow(/Mainnet endpoint/);
    expect(mockCreateRpcServer).not.toHaveBeenCalled();
  });

  it("accepts the default Testnet RPC URL", async () => {
    process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] =
      "Test SDF Network ; September 2015";
    process.env["NEXT_PUBLIC_STELLAR_RPC_URL"] =
      "https://soroban-testnet.stellar.org";
    const { getRpcServer } = await import("@/lib/stellar");
    expect(() => getRpcServer()).not.toThrow();
    expect(mockCreateRpcServer).toHaveBeenCalled();
  });

  it("accepts a custom Testnet RPC URL", async () => {
    process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] =
      "Test SDF Network ; September 2015";
    process.env["NEXT_PUBLIC_STELLAR_RPC_URL"] =
      "https://my-testnet-rpc.example.com";
    const { getRpcServer } = await import("@/lib/stellar");
    expect(() => getRpcServer()).not.toThrow();
    expect(mockCreateRpcServer).toHaveBeenCalled();
  });
});
