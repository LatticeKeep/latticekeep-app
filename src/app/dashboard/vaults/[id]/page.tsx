"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import {
  Shield,
  ArrowLeft,
  Copy,
  CheckCircle,
  FileText,
  Plus,
  ExternalLink,
} from "lucide-react";
import type { Vault } from "@/lib/db/schema";
import type { Proposal } from "@/lib/db/schema";
import { VaultFlowVisualizer } from "@/components/visualizer/VaultFlowVisualizer";
import { ProposalComposer } from "@/components/vault/ProposalComposer";
import { VaultTabs } from "@/components/vault/VaultTabs";

const STELLAR_EXPERT_NETWORKS: Record<string, string> = {
  testnet: "testnet",
  public: "public",
  mainnet: "public",
};

function getStellarExpertTxUrl(
  network: string,
  txHash: string,
): string | null {
  const slug = STELLAR_EXPERT_NETWORKS[network.toLowerCase()];
  if (!slug) return null;
  return `https://stellar.expert/explorer/${slug}/tx/${txHash}`;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="text-lattice-muted transition-colors hover:text-white"
    >
      {copied ? (
        <CheckCircle className="h-3.5 w-3.5 text-lattice-success" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
    </button>
  );
}

function DeploymentTransaction({
  network,
  txHash,
}: {
  network: string;
  txHash: string | null;
}) {
  if (!txHash) {
    return (
      <div>
        <p className="text-lattice-muted">Deployment Transaction</p>
        <p className="text-xs text-lattice-muted">N/A</p>
      </div>
    );
  }

  const url = getStellarExpertTxUrl(network, txHash);
  const shortHash = `${txHash.slice(0, 8)}…${txHash.slice(-8)}`;

  return (
    <div>
      <p className="text-lattice-muted">Deployment Transaction</p>
      <div className="flex items-center gap-1.5">
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            title={txHash}
            className="inline-flex items-center gap-1 font-mono text-xs text-lattice-accent transition-colors hover:text-white"
          >
            {shortHash}
            <ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <span className="font-mono text-xs text-white" title={txHash}>
            {shortHash}
          </span>
        )}
        <CopyButton text={txHash} />
      </div>
    </div>
  );
}

export default function VaultDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [vault, setVault] = useState<Vault | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showComposer, setShowComposer] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch(`/api/vaults/${id}`).then((r) => r.json()),
      fetch(`/api/vaults/${id}/proposals`).then((r) => r.json()),
    ])
      .then(([v, p]) => {
        if (v.error) throw new Error(v.error);
        setVault(v);
        setProposals(Array.isArray(p) ? p : []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-sm text-lattice-muted">Loading vault...</p>
      </div>
    );
  }

  if (error || !vault) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/vaults"
          className="inline-flex items-center gap-1 text-sm text-lattice-muted hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to vaults
        </Link>
        <div className="rounded-lg border border-lattice-danger/30 bg-lattice-danger/10 p-4">
          <p className="text-sm text-lattice-danger">
            {error ?? "Vault not found"}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/vaults"
        className="inline-flex items-center gap-1 text-sm text-lattice-muted hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to vaults
      </Link>

      <div className="rounded-lg border border-lattice-border bg-lattice-panel p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <Shield className="h-6 w-6 text-lattice-accent" />
            <div>
              <h1 className="text-lg font-semibold text-white">
                {vault.label}
              </h1>
              <div className="flex items-center gap-2 font-mono text-xs text-lattice-muted">
                <span>{vault.contractId}</span>
                <CopyButton text={vault.contractId} />
              </div>
            </div>
          </div>
          <span className="rounded-full bg-lattice-success/10 px-2 py-0.5 text-xs text-lattice-success">
            {vault.network}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-lattice-border pt-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-lattice-muted">Verifier</p>
            <p className="font-mono text-xs text-white">
              {vault.verifierId
                ? `${vault.verifierId.slice(0, 8)}...`
                : "N/A"}
            </p>
          </div>
          <div>
            <p className="text-lattice-muted">Last Indexed Ledger</p>
            <p className="text-white">
              {vault.lastIndexedLedger.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-lattice-muted">Registered</p>
            <p className="text-white">
              {new Date(vault.createdAt).toLocaleDateString()}
            </p>
          </div>
          <DeploymentTransaction
            network={vault.network}
            txHash={vault.createdTxHash}
          />
        </div>
      </div>

      <VaultFlowVisualizer
        defaultMode="live-trace"
        activeVaultId={vault.contractId}
      />

      <VaultTabs vaultId={vault.contractId} />

      <div>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium text-white">Proposals</h2>
          <div className="flex items-center gap-2">
            <span className="text-sm text-lattice-muted">
              {proposals.length} total
            </span>
            <button
              onClick={() => setShowComposer(!showComposer)}
              className="flex items-center gap-1 rounded-md bg-lattice-accent px-3 py-1.5 text-xs font-medium text-white"
            >
              <Plus className="h-3 w-3" />
              New Proposal
            </button>
          </div>
        </div>

        {showComposer && (
          <div className="mt-4">
            <ProposalComposer vaultId={vault.contractId} />
          </div>
        )}

        {proposals.length === 0 ? (
          <div className="mt-4 rounded-lg border border-lattice-border bg-lattice-panel p-6 text-center">
            <FileText className="mx-auto h-8 w-8 text-lattice-muted" />
            <p className="mt-2 text-sm text-lattice-muted">
              No proposals yet for this vault.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            {proposals.map((p) => (
              <Link
                key={p.id}
                href={`/dashboard/proposals/${p.id}?vault=${vault.contractId}`}
                className="flex items-center justify-between rounded-lg border border-lattice-border bg-lattice-panel p-4 transition-colors hover:border-lattice-accent/40"
              >
                <div>
                  <p className="text-sm font-medium text-white">{p.title}</p>
                  <p className="text-xs text-lattice-muted">
                    {p.kind} &middot;{" "}
                    {new Date(p.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    p.status === "collecting"
                      ? "bg-lattice-warning/10 text-lattice-warning"
                      : p.status === "executed"
                        ? "bg-lattice-success/10 text-lattice-success"
                        : "bg-lattice-muted/10 text-lattice-muted"
                  }`}
                >
                  {p.status}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
