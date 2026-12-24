import { NextResponse } from "next/server";
import { getProposal, listSignatures, updateProposalSimulation } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { getRpcServer } from "@/lib/stellar";
import { STELLAR_NETWORK_PASSPHRASE } from "@/lib/config";
import { parseContractError } from "@latticekeep/sdk";
import type { SignerSignatureInput } from "@latticekeep/sdk";
import { TransactionBuilder } from "@stellar/stellar-sdk";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ proposalId: string }> },
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  const { proposalId } = await params;
  const proposal = await getProposal(proposalId);
  if (!proposal) {
    return NextResponse.json(
      { error: "Proposal not found" },
      { status: 404 },
    );
  }

  try {
    const server = getRpcServer();
    const sigs = await listSignatures(proposalId);

    const body: Record<string, unknown> = await request.json().catch(() => ({}));
    const _useDummyPass = body["useDummyPass"] === true;

    const payloadJson = proposal.payloadJson as Record<string, unknown>;
    const feePayerPublicKey = payloadJson["feePayerPublicKey"] as string | undefined;

    if (!feePayerPublicKey) {
      return NextResponse.json(
        { error: "Proposal missing feePayerPublicKey in payloadJson" },
        { status: 400 },
      );
    }

    const _collectedSignatures: SignerSignatureInput[] = sigs.map((sig) => ({
      signerId: Uint8Array.from(Buffer.from(sig.signerIdHex, "hex")),
      sigData: Uint8Array.from(Buffer.from(sig.sigDataBase64, "base64")),
    }));

    const tx = TransactionBuilder.fromXDR(
      proposal.authEntryXdr,
      STELLAR_NETWORK_PASSPHRASE,
    );

    const sim = await server.simulateTransaction(tx);
    const simJson = JSON.parse(JSON.stringify(sim));

    let simSuccess = true;
    let vaultError: { code: number; name: string; message: string } | undefined;
    let cpuInstructions = 0;
    let readBytes = 0;
    const writeBytes = 0;
    let estimatedFeeStroops = "0";
    let envelopeBytes = 0;

    if ("error" in simJson && simJson.error) {
      simSuccess = false;
      const errorStr = typeof simJson.error === "string"
        ? simJson.error
        : JSON.stringify(simJson.error);
      const codeMatch = errorStr.match(/(\d{4})/);
      if (codeMatch) {
        const code = parseInt(codeMatch[1], 10);
        const info = parseContractError(code);
        vaultError = info
          ? { code: info.code, name: info.name, message: errorStr }
          : { code, name: "UnknownError", message: errorStr };
      }
    }

    if (simJson.cost) {
      cpuInstructions = parseInt(simJson.cost.cpuInsns, 10) || 0;
      readBytes = parseInt(simJson.cost.memBytes, 10) || 0;
    }

    if (simJson.minResourceFee) {
      estimatedFeeStroops = String(simJson.minResourceFee);
    }

    try {
      envelopeBytes = tx.toXDR().length;
    } catch {
      envelopeBytes = 0;
    }

    const result = {
      success: simSuccess,
      cpuInstructions,
      readBytes,
      writeBytes,
      estimatedFeeStroops,
      envelopeBytes,
      vaultError,
      signaturesCollected: sigs.length,
    };

    await updateProposalSimulation(proposalId, result);

    return NextResponse.json({
      proposalId,
      simulation: result,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Simulation failed",
        message: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 422 },
    );
  }
}
