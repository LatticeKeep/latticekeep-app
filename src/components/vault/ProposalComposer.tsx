"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2 } from "lucide-react";
import { useWallet } from "@/components/wallet/WalletProvider";
import { SignerKind } from "@latticekeep/sdk";

type ProposalTab = "transfer" | "governance" | "recovery";

interface TransferForm {
  destination: string;
  asset: string;
  amount: string;
}

interface GovernanceForm {
  action: string;
  signerId: string;
  signerKind: number;
}

export function ProposalComposer({ vaultId }: { vaultId: string }) {
  const router = useRouter();
  const wallet = useWallet();
  const [tab, setTab] = useState<ProposalTab>("transfer");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [transferForm, setTransferForm] = useState<TransferForm>({
    destination: "",
    asset: "native",
    amount: "10",
  });

  const [govForm, setGovForm] = useState<GovernanceForm>({
    action: "AddSigner",
    signerId: "",
    signerKind: SignerKind.MlDsa65,
  });

  async function handleSubmit() {
    if (!wallet.publicKey) {
      setError("Connect a wallet first");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      let title: string;
      let kind: string;
      const payloadJson: Record<string, unknown> = {
        feePayerPublicKey: wallet.publicKey,
      };

      if (tab === "transfer") {
        title = `Transfer ${transferForm.amount} ${transferForm.asset === "native" ? "XLM" : transferForm.asset}`;
        kind = "transfer";
        payloadJson["destination"] = transferForm.destination;
        payloadJson["asset"] = transferForm.asset;
        payloadJson["amount"] = transferForm.amount;
      } else if (tab === "governance") {
        title = `${govForm.action}`;
        kind = "governance";
        payloadJson["action"] = govForm.action;
        payloadJson["signerId"] = govForm.signerId;
        payloadJson["signerKind"] = govForm.signerKind;
      } else {
        title = "Guardian Recovery Proposal";
        kind = "recovery";
      }

      const authEntryXdr = Buffer.from("placeholder").toString("base64");
      const payloadHashHex = "0".repeat(64);

      const res = await fetch(`/api/vaults/${vaultId}/proposals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          title,
          payloadJson,
          authEntryXdr,
          payloadHashHex,
          nonce: Date.now().toString(),
          expirationLedger: 999999999,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to create proposal");
      }

      const proposal = await res.json();
      router.push(`/dashboard/proposals/${proposal.id}?vault=${vaultId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create proposal");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4">
      <h3 className="text-sm font-medium text-white">New Proposal</h3>

      <div className="mt-3 flex gap-1">
        {(["transfer", "governance", "recovery"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded px-2 py-1 text-xs transition-colors ${
              tab === t
                ? "bg-lattice-accent text-white"
                : "text-lattice-muted hover:text-white"
            }`}
          >
            {t === "transfer" ? "Asset Transfer (SAC)" : t === "governance" ? "Governance (Timelocked)" : "Recovery"}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-3">
        {tab === "transfer" && (
          <>
            <div>
              <label className="block text-xs text-lattice-muted">Asset</label>
              <select
                value={transferForm.asset}
                onChange={(e) => setTransferForm((p) => ({ ...p, asset: e.target.value }))}
                className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white"
              >
                <option value="native">Native XLM (Testnet)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-lattice-muted">Destination</label>
              <input
                type="text"
                value={transferForm.destination}
                onChange={(e) => setTransferForm((p) => ({ ...p, destination: e.target.value }))}
                placeholder="G... address"
                className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 font-mono text-xs text-white placeholder:text-lattice-muted/50"
              />
            </div>
            <div>
              <label className="block text-xs text-lattice-muted">Amount (XLM)</label>
              <input
                type="text"
                value={transferForm.amount}
                onChange={(e) => setTransferForm((p) => ({ ...p, amount: e.target.value }))}
                className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white"
              />
            </div>
          </>
        )}

        {tab === "governance" && (
          <>
            <div>
              <label className="block text-xs text-lattice-muted">Action</label>
              <select
                value={govForm.action}
                onChange={(e) => setGovForm((p) => ({ ...p, action: e.target.value }))}
                className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white"
              >
                <option value="AddSigner">Add Signer</option>
                <option value="RemoveSigner">Remove Signer</option>
                <option value="UpdateAuthMode">Update Auth Mode</option>
                <option value="SetAssetPolicy">Set Asset Policy</option>
                <option value="RemoveAssetPolicy">Remove Asset Policy</option>
                <option value="SetAllowlist">Set Allowlist</option>
                <option value="UpdateTimelockConfig">Update Timelock Config</option>
                <option value="UpdateGuardianConfig">Update Guardian Config</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-lattice-muted">Signer ID (hex)</label>
              <input
                type="text"
                value={govForm.signerId}
                onChange={(e) => setGovForm((p) => ({ ...p, signerId: e.target.value }))}
                placeholder="64 hex chars"
                className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 font-mono text-xs text-white placeholder:text-lattice-muted/50"
              />
            </div>
          </>
        )}

        {tab === "recovery" && (
          <p className="text-xs text-lattice-muted">
            Guardian recovery proposals allow ML-DSA guardians to propose a full ownership recovery.
          </p>
        )}
      </div>

      {error && (
        <p className="mt-2 text-xs text-lattice-danger">{error}</p>
      )}

      <button
        onClick={handleSubmit}
        disabled={submitting || !wallet.publicKey}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-lattice-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
      >
        {submitting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
        {submitting ? "Creating..." : "Create Proposal"}
      </button>
    </div>
  );
}
