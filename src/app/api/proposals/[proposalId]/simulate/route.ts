import { NextResponse } from "next/server";
import { getProposal, listSignatures, updateProposalSimulation } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { getRpcServer, getVaultClient } from "@/lib/stellar";
import { Account } from "@stellar/stellar-sdk";
import { buildSignedOrSimulatedProposalTx } from "@/lib/proposal-tx";
import type { DummySignerDescriptor, SignerKind } from "@latticekeep/sdk";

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
    const body: Record<string, unknown> = await request.json().catch(() => ({}));
    const useDummyPass = body["useDummyPass"] === true;

    const payloadJson = proposal.payloadJson as Record<string, unknown>;
    const feePayerPublicKey = payloadJson["feePayerPublicKey"] as string | undefined;

    if (!feePayerPublicKey) {
      return NextResponse.json(
        { error: "Proposal missing feePayerPublicKey in payloadJson" },
        { status: 400 },
      );
    }

    const sigs = await listSignatures(proposalId);

    let dummySignerDescriptors: DummySignerDescriptor[] | undefined;

    if (useDummyPass && sigs.length === 0) {
      const server = getRpcServer();
      const accountInfo = await server.getAccount(feePayerPublicKey);
      const sourceAccount = new Account(feePayerPublicKey, accountInfo.sequenceNumber());
      const client = getVaultClient(proposal.vaultId);
      const signers = await client.listSigners(sourceAccount);
      dummySignerDescriptors = signers.map((s) => ({
        signerId: s.id,
        kind: s.kind as SignerKind,
      }));
    }

    const result = await buildSignedOrSimulatedProposalTx({
      proposal: {
        vaultId: proposal.vaultId,
        kind: proposal.kind,
        payloadJson: proposal.payloadJson as Record<string, unknown>,
        authEntryXdr: proposal.authEntryXdr,
        nonce: proposal.nonce,
        expirationLedger: proposal.expirationLedger,
      },
      signatures: sigs.map((s) => ({
        signerIdHex: s.signerIdHex,
        signerKind: s.signerKind,
        sigDataBase64: s.sigDataBase64,
      })),
      feePayerPublicKey,
      useDummyPass,
      dummySignerDescriptors,
    });

    const simResult = {
      success: result.success,
      cpuInstructions: result.metrics?.cpuInstructions ?? 0,
      readBytes: result.metrics?.readBytes ?? 0,
      writeBytes: result.metrics?.writeBytes ?? 0,
      estimatedFeeStroops: result.metrics?.estimatedFeeStroops ?? "0",
      envelopeBytes: result.metrics?.envelopeBytes ?? 0,
      vaultError: result.vaultError,
      signaturesCollected: sigs.length,
    };

    await updateProposalSimulation(proposalId, simResult);

    return NextResponse.json({
      proposalId,
      simulation: simResult,
      assembledTxXdr: result.assembledTxXdr,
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
