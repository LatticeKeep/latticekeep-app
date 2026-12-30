import { NextResponse } from "next/server";
import {
  getProposal,
  listSignatures,
  insertSignature,
  checkRateLimit,
} from "@/lib/db/queries";
import { isDatabaseConfigured } from "@/lib/db";
import { addSignatureSchema } from "@/lib/validation";
import { verifySubmittedSignature } from "@/lib/signature-verify";
import { getVaultClient, getVerifiedRpcServer } from "@/lib/stellar";
import { Account } from "@stellar/stellar-sdk";
import { parseBody } from "@/lib/request-guard";
import { getRequesterIp } from "@/lib/requester-ip";

export async function GET(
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

  const signatures = await listSignatures(proposalId);
  const redacted = signatures.map((s) => ({
    id: s.id,
    proposalId: s.proposalId,
    signerIdHex: s.signerIdHex,
    signerKind: s.signerKind,
    signedVia: s.signedVia,
    createdAt: s.createdAt,
  }));
  return NextResponse.json(redacted);
}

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

  if (proposal.status !== "collecting") {
    return NextResponse.json(
      { error: "Proposal is no longer collecting signatures" },
      { status: 409 },
    );
  }

  // Abuse gate: rate-limit by requester IP before any expensive work.
  // x-real-ip is set by Vercel and cannot be spoofed by the client.
  const requesterIp = getRequesterIp(request);
  const abuseCheck = await checkRateLimit(
    "signature-abuse-gate",
    requesterIp,
    2,
  );
  if (!abuseCheck.allowed) {
    return NextResponse.json(
      {
        error: "Too many requests",
        retryAfter: abuseCheck.retryAfterSeconds,
      },
      { status: 429 },
    );
  }

  const bodyResult = await parseBody(request, addSignatureSchema);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.error, issues: bodyResult.issues },
      { status: 400 },
    );
  }
  const parsed = bodyResult.data;

  // Verify the signature cryptographically BEFORE making any RPC calls
  const verifyResult = verifySubmittedSignature({
    signerIdHex: parsed.signerIdHex,
    signerKind: parsed.signerKind,
    sigDataBase64: parsed.sigDataBase64,
    payloadHashHex: proposal.payloadHashHex,
  });

  if (!verifyResult.valid) {
    return NextResponse.json(
      { error: "Signature verification failed", detail: verifyResult.error },
      { status: 400 },
    );
  }

  // Check for duplicate signature before RPC lookup
  const existingSignatures = await listSignatures(proposalId);
  const alreadySubmitted = existingSignatures.some(
    (s) => s.signerIdHex === parsed.signerIdHex,
  );
  if (alreadySubmitted) {
    return NextResponse.json(
      { error: "Duplicate signature for this signer" },
      { status: 409 },
    );
  }

  // Rate-limit RPC-intensive signer lookup per proposal+signer to avoid
  // cross-signer throttling while still protecting RPC calls.
  const rateCheck = await checkRateLimit(
    "signature-signer-verify",
    `${proposalId}:${parsed.signerIdHex}`,
    3,
  );
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error: "Too many signature submissions for this proposal",
        retryAfter: rateCheck.retryAfterSeconds,
      },
      { status: 429 },
    );
  }

  // Verify the signer is registered on the vault via on-chain lookup
  const payloadJson = proposal.payloadJson as Record<string, unknown>;
  const feePayerPublicKey = payloadJson["feePayerPublicKey"] as string | undefined;
  if (!feePayerPublicKey) {
    return NextResponse.json(
      { error: "Proposal missing feePayerPublicKey" },
      { status: 400 },
    );
  }

  let vaultSigners: Array<{ id: Uint8Array; kind: number }>;
  try {
    const server = await getVerifiedRpcServer();
    const accountInfo = await server.getAccount(feePayerPublicKey);
    const sourceAccount = new Account(feePayerPublicKey, accountInfo.sequenceNumber());
    const client = getVaultClient(proposal.vaultId);
    vaultSigners = await client.listSigners(sourceAccount);
  } catch {
    return NextResponse.json(
      { error: "Failed to query vault signers from Soroban RPC" },
      { status: 502 },
    );
  }

  const toHex = (bytes: Uint8Array) =>
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

  const registeredSigner = vaultSigners.find(
    (s) => toHex(s.id) === parsed.signerIdHex,
  );
  if (!registeredSigner) {
    return NextResponse.json(
      { error: "Signer is not registered on this vault" },
      { status: 403 },
    );
  }

  if (registeredSigner.kind !== parsed.signerKind) {
    return NextResponse.json(
      {
        error: `Signer kind mismatch: vault has ${registeredSigner.kind}, request claims ${parsed.signerKind}`,
      },
      { status: 400 },
    );
  }

  const rows = await insertSignature({
    proposalId,
    ...parsed,
  });

  if (rows.length === 0) {
    return NextResponse.json(
      { error: "Duplicate signature for this signer" },
      { status: 409 },
    );
  }

  return NextResponse.json(
    {
      id: rows[0]!.id,
      proposalId: rows[0]!.proposalId,
      signerIdHex: rows[0]!.signerIdHex,
      signerKind: rows[0]!.signerKind,
      signedVia: rows[0]!.signedVia,
      createdAt: rows[0]!.createdAt,
    },
    { status: 201 },
  );
}
