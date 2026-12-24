import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { VERIFIER_CONTRACT_ID, VAULT_WASM_HASH } from "@/lib/config";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    network: "testnet",
    dbConfigured: isDatabaseConfigured(),
    verifierId: VERIFIER_CONTRACT_ID,
    vaultWasmHash: VAULT_WASM_HASH,
  });
}
