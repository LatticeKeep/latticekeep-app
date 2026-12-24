"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  FileText,
  Clock,
  CheckCircle,
  PenTool,
  Loader2,
} from "lucide-react";
import type { Proposal, PartialSignature } from "@/lib/db/schema";

const SIGNER_KIND_LABELS: Record<number, string> = {
  0: "Ed25519",
  1: "ML-DSA-44",
  2: "ML-DSA-65",
  3: "ML-DSA-87",
};

export default function ProposalDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string }>;
}) {
  const { proposalId } = use(params);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [signatures, setSignatures] = useState<PartialSignature[]>([]);
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(`/api/proposals/${proposalId}/signatures`).then(async (r) => {
        if (!r.ok) return { error: true, sigs: [] };
        return { error: false, sigs: await r.json() };
      }),
    ])
      .then(([sigResult]) => {
        if (sigResult.error) {
          setError("Failed to load proposal");
          return;
        }
        setSignatures(Array.isArray(sigResult.sigs) ? sigResult.sigs : []);
      })
      .finally(() => setLoading(false));

    fetch(`/api/proposals/${proposalId}/signatures`)
      .then(() => {})
      .catch(() => {});
  }, [proposalId]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const vaultId = searchParams.get("vault");
    if (!vaultId) return;

    fetch(`/api/vaults/${vaultId}/proposals`)
      .then((r) => r.json())
      .then((proposals: Proposal[]) => {
        const found = proposals.find((p) => p.id === proposalId);
        if (found) setProposal(found);
      })
      .catch(() => {});
  }, [proposalId]);

  async function handleSimulate() {
    setSimulating(true);
    try {
      const res = await fetch(`/api/proposals/${proposalId}/simulate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Simulation failed");
      if (proposal) {
        setProposal({ ...proposal, lastSimJson: data.simulation });
      }
    } catch {
      // simulation failure is non-critical
    } finally {
      setSimulating(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-sm text-lattice-muted">Loading proposal...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href="/dashboard/vaults"
        className="inline-flex items-center gap-1 text-sm text-lattice-muted hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to vaults
      </Link>

      {error && (
        <div className="rounded-lg border border-lattice-danger/30 bg-lattice-danger/10 p-4">
          <p className="text-sm text-lattice-danger">{error}</p>
        </div>
      )}

      {proposal && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-5">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <FileText className="h-5 w-5 text-lattice-accent" />
              <div>
                <h1 className="text-lg font-semibold text-white">
                  {proposal.title}
                </h1>
                <p className="text-xs text-lattice-muted">
                  {proposal.kind} &middot; Created{" "}
                  {new Date(proposal.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                proposal.status === "collecting"
                  ? "bg-lattice-warning/10 text-lattice-warning"
                  : proposal.status === "executed"
                    ? "bg-lattice-success/10 text-lattice-success"
                    : "bg-lattice-muted/10 text-lattice-muted"
              }`}
            >
              {proposal.status}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 border-t border-lattice-border pt-4 text-sm">
            <div>
              <p className="text-lattice-muted">Expiration Ledger</p>
              <p className="text-white">
                {proposal.expirationLedger.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-lattice-muted">Nonce</p>
              <p className="font-mono text-xs text-white">{proposal.nonce}</p>
            </div>
          </div>

          <div className="mt-4 flex gap-3 border-t border-lattice-border pt-4">
            <button
              onClick={handleSimulate}
              disabled={simulating}
              className="flex items-center gap-2 rounded-md bg-lattice-panel border border-lattice-border px-4 py-2 text-sm text-lattice-muted transition-colors hover:text-white disabled:opacity-50"
            >
              {simulating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Clock className="h-4 w-4" />
              )}
              Simulate
            </button>
          </div>
        </div>
      )}

      <div>
        <h2 className="text-lg font-medium text-white">
          Collected Signatures ({signatures.length})
        </h2>

        {signatures.length === 0 ? (
          <div className="mt-4 rounded-lg border border-lattice-border bg-lattice-panel p-6 text-center">
            <PenTool className="mx-auto h-8 w-8 text-lattice-muted" />
            <p className="mt-2 text-sm text-lattice-muted">
              No signatures collected yet. Use the SDK or CLI to add
              signatures.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            {signatures.map((sig) => (
              <div
                key={sig.id}
                className="flex items-center justify-between rounded-lg border border-lattice-border bg-lattice-panel p-4"
              >
                <div className="flex items-center gap-3">
                  <CheckCircle className="h-4 w-4 text-lattice-success" />
                  <div>
                    <p className="font-mono text-xs text-white">
                      {sig.signerIdHex.slice(0, 16)}...
                    </p>
                    <p className="text-xs text-lattice-muted">
                      {SIGNER_KIND_LABELS[sig.signerKind] ?? "Unknown"} via{" "}
                      {sig.signedVia}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-lattice-muted">
                  {new Date(sig.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
