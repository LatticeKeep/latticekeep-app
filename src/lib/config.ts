export const STELLAR_RPC_URL =
  process.env["NEXT_PUBLIC_STELLAR_RPC_URL"] ?? "https://soroban-testnet.stellar.org";

export const STELLAR_NETWORK_PASSPHRASE =
  process.env["NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE"] ?? "Test SDF Network ; September 2015";

export const VERIFIER_CONTRACT_ID =
  process.env["NEXT_PUBLIC_VERIFIER_CONTRACT_ID"] ??
  "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";

export const VAULT_WASM_HASH =
  process.env["NEXT_PUBLIC_VAULT_WASM_HASH"] ??
  "b2ecc442c1a7d6ddec4eb1ddba3c2d949c6da76f18f205bcd103d08bde1111ac";

export const MLDSA_CONTEXT =
  process.env["NEXT_PUBLIC_MLDSA_CONTEXT"] ?? "latticekeep-mldsa-v1";

export function isTestnet(): boolean {
  return STELLAR_NETWORK_PASSPHRASE === "Test SDF Network ; September 2015";
}

export function isMainnet(): boolean {
  return STELLAR_NETWORK_PASSPHRASE === "Public Global Stellar Network ; September 2015";
}
