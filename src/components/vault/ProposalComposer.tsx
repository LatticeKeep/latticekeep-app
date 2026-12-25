"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2 } from "lucide-react";
import { useWallet } from "@/components/wallet/WalletProvider";
import { SignerKind, SignerRole } from "@latticekeep/sdk";
import type { AuthMode, GuardianConfig } from "@latticekeep/sdk";
import { prepareProposalAuthData } from "@/lib/proposal-tx";

type ProposalTab = "transfer" | "governance" | "recovery";

interface TransferForm {
  destination: string;
  asset: string;
  customAsset: string;
  amount: string;
}

type GovAction =
  | "AddSigner"
  | "RemoveSigner"
  | "UpdateAuthMode"
  | "SetAssetPolicy"
  | "RemoveAssetPolicy"
  | "SetAllowlist"
  | "UpdateTimelockConfig"
  | "UpdateGuardianConfig";

interface GovernanceForm {
  action: GovAction;
  signerId: string;
  signerKind: number;
  signerRole: number;
  authModeTag: "HybridRequired" | "PostQuantumOnly";
  minEd25519: number;
  minMldsa: number;
  policyAsset: string;
  policyLimit: string;
  policyWindow: number;
  policyAllowlist: boolean;
  allowlistDestination: string;
  allowed: boolean;
  timelockLedgers: number;
  proposalGraceLedgers: number;
  guardianEnabled: boolean;
  guardianThreshold: number;
  guardianDelayLedgers: number;
}

interface RecoveryForm {
  newOwnerEd25519Id: string;
  newOwnerMlDsaId: string;
  newOwnerMlDsaKind: number;
  authModeTag: "HybridRequired" | "PostQuantumOnly";
  minEd25519: number;
  minMldsa: number;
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
    customAsset: "",
    amount: "10",
  });

  const [govForm, setGovForm] = useState<GovernanceForm>({
    action: "AddSigner",
    signerId: "",
    signerKind: SignerKind.MlDsa65,
    signerRole: SignerRole.Owner,
    authModeTag: "HybridRequired",
    minEd25519: 1,
    minMldsa: 1,
    policyAsset: "native",
    policyLimit: "1000",
    policyWindow: 17280,
    policyAllowlist: false,
    allowlistDestination: "",
    allowed: true,
    timelockLedgers: 17280,
    proposalGraceLedgers: 17280,
    guardianEnabled: false,
    guardianThreshold: 1,
    guardianDelayLedgers: 17280,
  });

  const [recoveryForm, setRecoveryForm] = useState<RecoveryForm>({
    newOwnerEd25519Id: "",
    newOwnerMlDsaId: "",
    newOwnerMlDsaKind: SignerKind.MlDsa65,
    authModeTag: "HybridRequired",
    minEd25519: 1,
    minMldsa: 1,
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
        const resolvedAsset = transferForm.asset === "custom" ? transferForm.customAsset : transferForm.asset;
        title = `Transfer ${transferForm.amount} ${resolvedAsset === "native" ? "XLM" : resolvedAsset.slice(0, 8) + "..."}`;
        kind = "transfer";
        payloadJson["destination"] = transferForm.destination;
        payloadJson["asset"] = resolvedAsset;
        payloadJson["amount"] = transferForm.amount;
      } else if (tab === "governance") {
        title = govForm.action;
        kind = "governance";
        payloadJson["action"] = govForm.action;

        switch (govForm.action) {
          case "AddSigner":
            payloadJson["signerId"] = govForm.signerId;
            payloadJson["signerKind"] = govForm.signerKind;
            payloadJson["signerRole"] = govForm.signerRole;
            break;
          case "RemoveSigner":
            payloadJson["signerId"] = govForm.signerId;
            break;
          case "UpdateAuthMode": {
            const authMode: AuthMode = govForm.authModeTag === "HybridRequired"
              ? { tag: "HybridRequired", config: { minEd25519: govForm.minEd25519, minMldsa: govForm.minMldsa } }
              : { tag: "PostQuantumOnly", config: { minMldsa: govForm.minMldsa } };
            payloadJson["authMode"] = authMode;
            break;
          }
          case "SetAssetPolicy":
            payloadJson["policyAsset"] = govForm.policyAsset;
            payloadJson["policy"] = {
              limit: BigInt(Math.round(parseFloat(govForm.policyLimit) * 10_000_000)),
              windowLedgers: govForm.policyWindow,
              allowlistEnabled: govForm.policyAllowlist,
            };
            break;
          case "RemoveAssetPolicy":
            payloadJson["policyAsset"] = govForm.policyAsset;
            break;
          case "SetAllowlist":
            payloadJson["policyAsset"] = govForm.policyAsset;
            payloadJson["allowlistDestination"] = govForm.allowlistDestination;
            payloadJson["allowed"] = govForm.allowed;
            break;
          case "UpdateTimelockConfig":
            payloadJson["timelockLedgers"] = govForm.timelockLedgers;
            payloadJson["proposalGraceLedgers"] = govForm.proposalGraceLedgers;
            break;
          case "UpdateGuardianConfig": {
            const guardianConfig: GuardianConfig = {
              enabled: govForm.guardianEnabled,
              threshold: govForm.guardianThreshold,
              delayLedgers: govForm.guardianDelayLedgers,
            };
            payloadJson["guardianConfig"] = guardianConfig;
            break;
          }
        }
      } else {
        title = "Guardian Recovery Proposal";
        kind = "recovery";
        const newOwners = [];
        if (recoveryForm.newOwnerEd25519Id) {
          newOwners.push({ id: recoveryForm.newOwnerEd25519Id, kind: SignerKind.Ed25519, role: SignerRole.Owner });
        }
        if (recoveryForm.newOwnerMlDsaId) {
          newOwners.push({ id: recoveryForm.newOwnerMlDsaId, kind: recoveryForm.newOwnerMlDsaKind, role: SignerRole.Owner });
        }
        payloadJson["newOwners"] = newOwners;
        const newAuthMode: AuthMode = recoveryForm.authModeTag === "HybridRequired"
          ? { tag: "HybridRequired", config: { minEd25519: recoveryForm.minEd25519, minMldsa: recoveryForm.minMldsa } }
          : { tag: "PostQuantumOnly", config: { minMldsa: recoveryForm.minMldsa } };
        payloadJson["newAuthMode"] = newAuthMode;
      }

      const authData = await prepareProposalAuthData({
        vaultId,
        kind,
        payloadJson,
        feePayerPublicKey: wallet.publicKey,
      });

      const res = await fetch(`/api/vaults/${vaultId}/proposals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          title,
          payloadJson,
          authEntryXdr: authData.authEntryXdr,
          payloadHashHex: authData.payloadHashHex,
          nonce: authData.nonce,
          expirationLedger: authData.expirationLedger,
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
                <option value="custom">Custom SAC (C...)</option>
              </select>
            </div>
            {transferForm.asset === "custom" && (
              <div>
                <label className="block text-xs text-lattice-muted">SAC Contract ID</label>
                <input
                  type="text"
                  value={transferForm.customAsset}
                  onChange={(e) => setTransferForm((p) => ({ ...p, customAsset: e.target.value }))}
                  placeholder="C... contract address"
                  className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 font-mono text-xs text-white placeholder:text-lattice-muted/50"
                />
              </div>
            )}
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
              <label className="block text-xs text-lattice-muted">Amount</label>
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
                onChange={(e) => setGovForm((p) => ({ ...p, action: e.target.value as GovAction }))}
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

            {(govForm.action === "AddSigner" || govForm.action === "RemoveSigner") && (
              <>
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
                {govForm.action === "AddSigner" && (
                  <>
                    <div>
                      <label className="block text-xs text-lattice-muted">Signer Kind</label>
                      <select
                        value={govForm.signerKind}
                        onChange={(e) => setGovForm((p) => ({ ...p, signerKind: parseInt(e.target.value, 10) }))}
                        className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white"
                      >
                        <option value={0}>Ed25519</option>
                        <option value={1}>ML-DSA-44</option>
                        <option value={2}>ML-DSA-65</option>
                        <option value={3}>ML-DSA-87</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-lattice-muted">Signer Role</label>
                      <select
                        value={govForm.signerRole}
                        onChange={(e) => setGovForm((p) => ({ ...p, signerRole: parseInt(e.target.value, 10) }))}
                        className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white"
                      >
                        <option value={0}>Owner</option>
                        <option value={1}>Guardian</option>
                      </select>
                    </div>
                  </>
                )}
              </>
            )}

            {govForm.action === "UpdateAuthMode" && (
              <>
                <div>
                  <label className="block text-xs text-lattice-muted">Auth Mode</label>
                  <select
                    value={govForm.authModeTag}
                    onChange={(e) => setGovForm((p) => ({ ...p, authModeTag: e.target.value as "HybridRequired" | "PostQuantumOnly" }))}
                    className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white"
                  >
                    <option value="HybridRequired">Hybrid Required</option>
                    <option value="PostQuantumOnly">Post-Quantum Only</option>
                  </select>
                </div>
                {govForm.authModeTag === "HybridRequired" && (
                  <div>
                    <label className="block text-xs text-lattice-muted">Min Ed25519</label>
                    <input type="number" value={govForm.minEd25519} onChange={(e) => setGovForm((p) => ({ ...p, minEd25519: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
                  </div>
                )}
                <div>
                  <label className="block text-xs text-lattice-muted">Min ML-DSA</label>
                  <input type="number" value={govForm.minMldsa} onChange={(e) => setGovForm((p) => ({ ...p, minMldsa: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
                </div>
              </>
            )}

            {(govForm.action === "SetAssetPolicy" || govForm.action === "RemoveAssetPolicy" || govForm.action === "SetAllowlist") && (
              <div>
                <label className="block text-xs text-lattice-muted">Asset</label>
                <input type="text" value={govForm.policyAsset} onChange={(e) => setGovForm((p) => ({ ...p, policyAsset: e.target.value }))} placeholder="native or C..." className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 font-mono text-xs text-white placeholder:text-lattice-muted/50" />
              </div>
            )}

            {govForm.action === "SetAssetPolicy" && (
              <>
                <div>
                  <label className="block text-xs text-lattice-muted">Limit (XLM/tokens)</label>
                  <input type="text" value={govForm.policyLimit} onChange={(e) => setGovForm((p) => ({ ...p, policyLimit: e.target.value }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-lattice-muted">Window (ledgers)</label>
                  <input type="number" value={govForm.policyWindow} onChange={(e) => setGovForm((p) => ({ ...p, policyWindow: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
                </div>
                <label className="mt-1 flex items-center gap-2 text-xs text-lattice-muted">
                  <input type="checkbox" checked={govForm.policyAllowlist} onChange={(e) => setGovForm((p) => ({ ...p, policyAllowlist: e.target.checked }))} />
                  Enable allowlist
                </label>
              </>
            )}

            {govForm.action === "SetAllowlist" && (
              <>
                <div>
                  <label className="block text-xs text-lattice-muted">Destination Address</label>
                  <input type="text" value={govForm.allowlistDestination} onChange={(e) => setGovForm((p) => ({ ...p, allowlistDestination: e.target.value }))} placeholder="G... address" className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 font-mono text-xs text-white placeholder:text-lattice-muted/50" />
                </div>
                <label className="mt-1 flex items-center gap-2 text-xs text-lattice-muted">
                  <input type="checkbox" checked={govForm.allowed} onChange={(e) => setGovForm((p) => ({ ...p, allowed: e.target.checked }))} />
                  Allowed
                </label>
              </>
            )}

            {govForm.action === "UpdateTimelockConfig" && (
              <>
                <div>
                  <label className="block text-xs text-lattice-muted">Timelock (ledgers)</label>
                  <input type="number" value={govForm.timelockLedgers} onChange={(e) => setGovForm((p) => ({ ...p, timelockLedgers: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-lattice-muted">Proposal Grace (ledgers)</label>
                  <input type="number" value={govForm.proposalGraceLedgers} onChange={(e) => setGovForm((p) => ({ ...p, proposalGraceLedgers: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
                </div>
              </>
            )}

            {govForm.action === "UpdateGuardianConfig" && (
              <>
                <label className="mt-1 flex items-center gap-2 text-xs text-lattice-muted">
                  <input type="checkbox" checked={govForm.guardianEnabled} onChange={(e) => setGovForm((p) => ({ ...p, guardianEnabled: e.target.checked }))} />
                  Guardian Enabled
                </label>
                <div>
                  <label className="block text-xs text-lattice-muted">Threshold</label>
                  <input type="number" value={govForm.guardianThreshold} onChange={(e) => setGovForm((p) => ({ ...p, guardianThreshold: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-lattice-muted">Delay (ledgers)</label>
                  <input type="number" value={govForm.guardianDelayLedgers} onChange={(e) => setGovForm((p) => ({ ...p, guardianDelayLedgers: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
                </div>
              </>
            )}
          </>
        )}

        {tab === "recovery" && (
          <>
            <p className="text-xs text-lattice-muted">
              Guardian recovery proposals allow ML-DSA guardians to propose a full ownership recovery.
            </p>
            <div>
              <label className="block text-xs text-lattice-muted">New Ed25519 Owner ID (hex, optional)</label>
              <input type="text" value={recoveryForm.newOwnerEd25519Id} onChange={(e) => setRecoveryForm((p) => ({ ...p, newOwnerEd25519Id: e.target.value }))} placeholder="64 hex chars" className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 font-mono text-xs text-white placeholder:text-lattice-muted/50" />
            </div>
            <div>
              <label className="block text-xs text-lattice-muted">New ML-DSA Owner ID (hex, optional)</label>
              <input type="text" value={recoveryForm.newOwnerMlDsaId} onChange={(e) => setRecoveryForm((p) => ({ ...p, newOwnerMlDsaId: e.target.value }))} placeholder="64 hex chars" className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 font-mono text-xs text-white placeholder:text-lattice-muted/50" />
            </div>
            <div>
              <label className="block text-xs text-lattice-muted">ML-DSA Kind</label>
              <select value={recoveryForm.newOwnerMlDsaKind} onChange={(e) => setRecoveryForm((p) => ({ ...p, newOwnerMlDsaKind: parseInt(e.target.value, 10) }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white">
                <option value={1}>ML-DSA-44</option>
                <option value={2}>ML-DSA-65</option>
                <option value={3}>ML-DSA-87</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-lattice-muted">New Auth Mode</label>
              <select value={recoveryForm.authModeTag} onChange={(e) => setRecoveryForm((p) => ({ ...p, authModeTag: e.target.value as "HybridRequired" | "PostQuantumOnly" }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white">
                <option value="HybridRequired">Hybrid Required</option>
                <option value="PostQuantumOnly">Post-Quantum Only</option>
              </select>
            </div>
            {recoveryForm.authModeTag === "HybridRequired" && (
              <div>
                <label className="block text-xs text-lattice-muted">Min Ed25519</label>
                <input type="number" value={recoveryForm.minEd25519} onChange={(e) => setRecoveryForm((p) => ({ ...p, minEd25519: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
              </div>
            )}
            <div>
              <label className="block text-xs text-lattice-muted">Min ML-DSA</label>
              <input type="number" value={recoveryForm.minMldsa} onChange={(e) => setRecoveryForm((p) => ({ ...p, minMldsa: parseInt(e.target.value, 10) || 0 }))} className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1.5 text-sm text-white" />
            </div>
          </>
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
        {submitting ? "Preparing on-chain auth..." : "Create Proposal"}
      </button>
    </div>
  );
}
