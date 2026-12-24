"use client";

import { useEffect, useState, use, useCallback } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  FileText,
  CheckCircle,
  PenTool,
  ExternalLink,
} from "lucide-react";
import type { Proposal, PartialSignature } from "@/lib/db/schema";
import { VaultFlowVisualizer } from "@/components/visualizer/VaultFlowVisualizer";
import { ProposalActionsPanel, SimulationPanel } from "@/components/vault/ProposalActionsPanel";

const SIGNER_KIND_LABELS: Record<number, string> = {
  0: "Ed25519",
  1: "ML-DSA-44",
  2: "ML-DSA-65",
  3: "ML-DSA-87",
};

interface SimResult {
  success: boolean;
  cpuInstructions: number;
  readBytes: number;
  writeBytes: number;
  estimatedFeeStroops: string;
  envelopeBytes: number;
  vaultError?: { code: number; name: string; message: string };
}

export default function ProposalDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string }>;
}) {
  const { proposalId } = use(params);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [signatures, setSignatures] = useState<PartialSignature[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [vaultId, setVaultId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const vid = searchParams.get("vault");
      if (vid) setVaultId(vid);

      const sigRes = await fetch(`/api/proposals/${proposalId}/signatures`);
      if (sigRes.ok) {
        const sigs = await sigRes.json();
        setSignatures(Array.isArray(sigs) ? sigs : []);
      }

      if (vid) {
        const propRes = await fetch(`/api/vaults/${vid}/proposals`);
        if (propRes.ok) {
          const proposals: Proposal[] = await propRes.json();
          const found = proposals.find((p) => p.id === proposalId);
          if (found) {
            setProposal(found);
            if (found.lastSimJson) {
              setSimResult(found.lastSimJson as SimResult);
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load proposal");
    } finally {
      setLoading(false);
    }
  }, [proposalId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSignatureAdded = useCallback(() => {
    loadData();
  }, [loadData]);

  const handleSimulated = useCallback((result: SimResult) => {
    setSimResult(result);
  }, []);

  const handleSubmitted = useCallback((hash: string) => {
    setTxHash(hash);
    if (proposal) {
      setProposal({ ...proposal, status: "executed", txHash: hash });
    }
  }, [proposal]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-sm text-lattice-muted">Loading proposal...</p>
      </div>
    );
  }

  const visualizerConfig = proposal
    ? {
        authMode: {
          tag: "HybridRequired",
          config: { minEd25519: 1, minMldsa: 1 },
        },
      }
    : undefined;

  const visualizerSigs = signatures.map((s) => ({
    signerKind: s.signerKind,
  }));

  const visualizerSimResult = simResult
    ? {
        success: simResult.success,
        errorCode: simResult.vaultError?.code,
      }
    : undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href={vaultId ? `/dashboard/vaults/${vaultId}` : "/dashboard/vaults"}
        className="inline-flex items-center gap-1 text-sm text-lattice-muted hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to vault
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

          {txHash && (
            <div className="mt-4 border-t border-lattice-border pt-4">
              <a
                href={`https://stellar.expert/explorer/testnet/tx/${txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-sm text-lattice-accent hover:underline"
              >
                View on StellarExpert <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          <div className="mt-4 border-t border-lattice-border pt-4">
            <ProposalActionsPanel
              proposal={proposal}
              signatures={signatures}
              onSignatureAdded={handleSignatureAdded}
              onSimulated={handleSimulated}
              onSubmitted={handleSubmitted}
            />
          </div>
        </div>
      )}

      <SimulationPanel result={simResult} />

      {vaultId && (
        <VaultFlowVisualizer
          defaultMode="live-trace"
          vaultConfig={visualizerConfig}
          collectedSignatures={visualizerSigs}
          simulationResult={visualizerSimResult}
          activeVaultId={vaultId}
        />
      )}

      <div>
        <h2 className="text-lg font-medium text-white">
          Collected Signatures ({signatures.length})
        </h2>

        {signatures.length === 0 ? (
          <div className="mt-4 rounded-lg border border-lattice-border bg-lattice-panel p-6 text-center">
            <PenTool className="mx-auto h-8 w-8 text-lattice-muted" />
            <p className="mt-2 text-sm text-lattice-muted">
              No signatures collected yet. Use the signing controls above.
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
