import { NextResponse } from "next/server";
import { getProposal, updateProposalSimulation } from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { getRpcServer } from "@/lib/stellar";
import { TransactionBuilder } from "@stellar/stellar-sdk";
import { STELLAR_NETWORK_PASSPHRASE } from "@/lib/config";

export async function POST(
  _request: Request,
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
    const tx = TransactionBuilder.fromXDR(
      proposal.authEntryXdr,
      STELLAR_NETWORK_PASSPHRASE,
    );

    const sim = await server.simulateTransaction(tx);
    const simJson = JSON.parse(JSON.stringify(sim));

    await updateProposalSimulation(proposalId, simJson);

    return NextResponse.json({
      proposalId,
      simulation: simJson,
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
