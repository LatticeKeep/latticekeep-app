import { NextResponse } from "next/server";
import { z } from "zod";
import { getProposal, listSignatures, updateProposalSimulation } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { getRpcServer, getVaultClient } from "@/lib/stellar";
import { Account } from "@stellar/stellar-sdk";
import { buildSignedOrSimulatedProposalTx } from "@/lib/proposal-tx";
import { parseBody } from "@/lib/request-guard";
import type { DummySignerDescriptor, SignerKind } from "@latticekeep/sdk";

const simulateSchema = z.object({
  useDummyPass: z.boolean().optional().default(false),
});

const TERMINAL_STATUSES = new Set(["submitted", "failed", "expired"]);

const SIM_COOLDOWN_MS = 5_000;
const lastSimTime = new Map<string, number>();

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

  if (TERMINAL_STATUSES.has(proposal.status)) {
    return NextResponse.json(
      { error: `Cannot simulate proposal in '${proposal.status}' status` },
      { status: 409 },
    );
  }

  const now = Date.now();
  const lastSim = lastSimTime.get(proposalId) ?? 0;
  if (now - lastSim < SIM_COOLDOWN_MS) {
    const retryAfter = Math.ceil((SIM_COOLDOWN_MS - (now - lastSim)) / 1000);
    return NextResponse.json(
      { error: "Simulation rate limit exceeded", retryAfterSeconds: retryAfter },
      { status: 429 },
    );
  }

  const bodyResult = await parseBody(request, simulateSchema);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, issues: bodyResult.issues },
      { status: 400 },
    );
  }

  const useDummyPass = bodyResult.data.useDummyPass ?? false;

  try {
    lastSimTime.set(proposalId, Date.now());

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
