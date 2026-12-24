"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Shield, AlertTriangle, Info, Loader2, ExternalLink } from "lucide-react";
import { VERIFIER_CONTRACT_ID, VAULT_WASM_HASH, STELLAR_NETWORK_PASSPHRASE } from "@/lib/config";
import { useWallet } from "@/components/wallet/WalletProvider";
import { buildDeployVaultTransaction, predictContractId, validateDeployParams } from "@/lib/deploy-vault";
import type { DeployVaultParams } from "@/lib/deploy-vault";
import { getRpcServer } from "@/lib/stellar";
import { SignerKind, SignerRole, computeMlDsaKeyHash } from "@latticekeep/sdk";
import type { InitialSigner, AuthMode, InitialAssetPolicy, AssetPolicy } from "@latticekeep/sdk";
import { Account } from "@stellar/stellar-sdk";

type Step = "config" | "review" | "sign";

interface DeployForm {
  label: string;
  authMode: "hybrid" | "pq-only";
  minEd25519: number;
  minMldsa: number;
  timelockLedgers: number;
  proposalGraceLedgers: number;
  guardianEnabled: boolean;
  guardianThreshold: number;
  guardianDelayLedgers: number;
  addNativePolicy: boolean;
  spendLimit: string;
  windowLedgers: number;
  allowlistAddress: string;
}

const DEFAULT_FORM: DeployForm = {
  label: "",
  authMode: "hybrid",
  minEd25519: 1,
  minMldsa: 1,
  timelockLedgers: 12,
  proposalGraceLedgers: 720,
  guardianEnabled: false,
  guardianThreshold: 1,
  guardianDelayLedgers: 24,
  addNativePolicy: false,
  spendLimit: "1000",
  windowLedgers: 17280,
  allowlistAddress: "",
};

function NumberField({
  label,
  value,
  onChange,
  min,
  help,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  help?: string;
}) {
  return (
    <div>
      <label className="block text-sm text-lattice-muted">{label}</label>
      <input
        type="number"
        value={value}
        min={min}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-3 py-2 text-sm text-white focus:border-lattice-accent focus:outline-none"
      />
      {help && <p className="mt-1 text-xs text-lattice-muted">{help}</p>}
    </div>
  );
}

export default function DeployPage() {
  const router = useRouter();
  const wallet = useWallet();
  const [step, setStep] = useState<Step>("config");
  const [form, setForm] = useState<DeployForm>(DEFAULT_FORM);
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [deployedContractId, setDeployedContractId] = useState<string | null>(null);

  const update = (partial: Partial<DeployForm>) =>
    setForm((prev) => ({ ...prev, ...partial }));

  const activeMlDsa = wallet.activeMldsaIndex >= 0
    ? wallet.mldsaKeypairs[wallet.activeMldsaIndex]
    : null;

  async function handleDeploy() {
    if (!wallet.adapter || !wallet.publicKey) {
      setError("Connect a wallet first");
      return;
    }

    setDeploying(true);
    setError(null);

    try {
      const initialSigners: InitialSigner[] = [];

      initialSigners.push({
        id: Uint8Array.from(Buffer.from(wallet.publicKey, "utf-8")).slice(0, 32),
        kind: SignerKind.Ed25519,
        role: SignerRole.Owner,
      });

      if (activeMlDsa) {
        initialSigners.push({
          id: computeMlDsaKeyHash(activeMlDsa.publicKey),
          kind: activeMlDsa.level === "ML-DSA-44"
            ? SignerKind.MlDsa44
            : activeMlDsa.level === "ML-DSA-65"
              ? SignerKind.MlDsa65
              : SignerKind.MlDsa87,
          role: SignerRole.Owner,
        });
      }

      const authMode: AuthMode = form.authMode === "hybrid"
        ? { tag: "HybridRequired", config: { minEd25519: form.minEd25519, minMldsa: form.minMldsa } }
        : { tag: "PostQuantumOnly", config: { minMldsa: form.minMldsa } };

      const initialPolicies: InitialAssetPolicy[] = [];
      if (form.addNativePolicy) {
        const policy: AssetPolicy = {
          limit: BigInt(Math.floor(parseFloat(form.spendLimit) * 10_000_000)),
          windowLedgers: form.windowLedgers,
          allowlistEnabled: !!form.allowlistAddress,
        };
        const allowlist = form.allowlistAddress ? [form.allowlistAddress] : [];
        initialPolicies.push({
          asset: "native",
          policy,
          allowlist,
        });
      }

      const deployParams: DeployVaultParams = {
        feePayerPublicKey: wallet.publicKey,
        initialSigners,
        authMode,
        timelockLedgers: form.timelockLedgers,
        proposalGraceLedgers: form.proposalGraceLedgers,
        guardianConfig: {
          enabled: form.guardianEnabled,
          threshold: form.guardianEnabled ? form.guardianThreshold : 0,
          delayLedgers: form.guardianEnabled ? form.guardianDelayLedgers : 0,
        },
        initialPolicies,
      };

      const errors = validateDeployParams(deployParams);
      if (errors.length > 0) {
        setError(errors.join("; "));
        setDeploying(false);
        return;
      }

      const server = getRpcServer();
      const accountInfo = await server.getAccount(wallet.publicKey);
      const sourceAccount = new Account(wallet.publicKey, accountInfo.sequenceNumber());

      const { transaction, salt } = buildDeployVaultTransaction(sourceAccount, deployParams);

      const sim = await server.simulateTransaction(transaction);
      if ("error" in sim && sim.error) {
        throw new Error(`Simulation failed: ${typeof sim.error === "string" ? sim.error : JSON.stringify(sim.error)}`);
      }

      const txXdr = transaction.toXDR();
      const signedXdr = await wallet.adapter.signTransaction(txXdr, STELLAR_NETWORK_PASSPHRASE);

      const { TransactionBuilder: TxBuilder } = await import("@stellar/stellar-sdk");
      const signedTx = TxBuilder.fromXDR(signedXdr, STELLAR_NETWORK_PASSPHRASE);
      const response = await server.sendTransaction(signedTx);

      if (response.status === "ERROR") {
        throw new Error("Transaction submission failed");
      }

      let txResult = await server.getTransaction(response.hash);
      let attempts = 0;
      while (txResult.status === "NOT_FOUND" && attempts < 30) {
        await new Promise((r) => setTimeout(r, 2000));
        txResult = await server.getTransaction(response.hash);
        attempts++;
      }

      if (txResult.status !== "SUCCESS") {
        throw new Error(`Transaction failed with status: ${txResult.status}`);
      }

      const contractId = predictContractId(wallet.publicKey, salt);
      setTxHash(response.hash);
      setDeployedContractId(contractId);

      await fetch("/api/vaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contractId, label: form.label }),
      });

      await fetch(`/api/vaults/${contractId}/sync`, { method: "POST" }).catch(() => {});

      router.push(`/dashboard/vaults/${contractId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deploy failed");
    } finally {
      setDeploying(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Deploy New Vault</h1>
        <p className="text-sm text-lattice-muted">
          Configure and deploy a post-quantum smart account on Testnet
        </p>
      </div>

      <div className="flex gap-2">
        {(["config", "review", "sign"] as const).map((s) => (
          <div
            key={s}
            className={`flex-1 rounded-full py-1 text-center text-xs font-medium ${
              step === s
                ? "bg-lattice-accent text-white"
                : "bg-lattice-panel text-lattice-muted"
            }`}
          >
            {s.charAt(0).toUpperCase() + s.slice(1)}
          </div>
        ))}
      </div>

      {step === "config" && (
        <div className="space-y-5 rounded-lg border border-lattice-border bg-lattice-panel p-5">
          <div>
            <label className="block text-sm text-lattice-muted">
              Vault Label
            </label>
            <input
              type="text"
              value={form.label}
              onChange={(e) => update({ label: e.target.value })}
              placeholder="My Quantum Vault"
              className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-3 py-2 text-sm text-white placeholder:text-lattice-muted/50 focus:border-lattice-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm text-lattice-muted">
              Auth Mode
            </label>
            <div className="mt-2 flex gap-3">
              {(["hybrid", "pq-only"] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => update({ authMode: mode })}
                  className={`flex-1 rounded-md border px-3 py-2 text-sm transition-colors ${
                    form.authMode === mode
                      ? "border-lattice-accent bg-lattice-accent/10 text-lattice-accent"
                      : "border-lattice-border text-lattice-muted hover:border-lattice-accent/40"
                  }`}
                >
                  {mode === "hybrid"
                    ? "Hybrid (Ed25519 + ML-DSA)"
                    : "Post-Quantum Only"}
                </button>
              ))}
            </div>
          </div>

          {form.authMode === "hybrid" && (
            <div className="grid grid-cols-2 gap-4">
              <NumberField
                label="Min Ed25519 Signers"
                value={form.minEd25519}
                onChange={(n) => update({ minEd25519: n })}
                min={1}
              />
              <NumberField
                label="Min ML-DSA Signers"
                value={form.minMldsa}
                onChange={(n) => update({ minMldsa: n })}
                min={1}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <NumberField
              label="Timelock (ledgers)"
              value={form.timelockLedgers}
              onChange={(n) => update({ timelockLedgers: n })}
              min={1}
              help="~5s per ledger"
            />
            <NumberField
              label="Proposal Grace (ledgers)"
              value={form.proposalGraceLedgers}
              onChange={(n) => update({ proposalGraceLedgers: n })}
              min={10}
              help="Time before proposals expire"
            />
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm text-lattice-muted">
              <input
                type="checkbox"
                checked={form.guardianEnabled}
                onChange={(e) =>
                  update({ guardianEnabled: e.target.checked })
                }
                className="rounded border-lattice-border"
              />
              Enable Guardian Recovery
            </label>
          </div>

          {form.guardianEnabled && (
            <div className="grid grid-cols-2 gap-4">
              <NumberField
                label="Guardian Threshold"
                value={form.guardianThreshold}
                onChange={(n) => update({ guardianThreshold: n })}
                min={1}
              />
              <NumberField
                label="Guardian Delay (ledgers)"
                value={form.guardianDelayLedgers}
                onChange={(n) => update({ guardianDelayLedgers: n })}
                min={1}
                help="Must exceed timelock"
              />
            </div>
          )}

          <div>
            <label className="flex items-center gap-2 text-sm text-lattice-muted">
              <input
                type="checkbox"
                checked={form.addNativePolicy}
                onChange={(e) => update({ addNativePolicy: e.target.checked })}
                className="rounded border-lattice-border"
              />
              Add Initial Native XLM Spending Policy
            </label>
          </div>

          {form.addNativePolicy && (
            <div className="space-y-3 rounded-md border border-lattice-border p-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-lattice-muted">Spend Limit (XLM)</label>
                  <input
                    type="text"
                    value={form.spendLimit}
                    onChange={(e) => update({ spendLimit: e.target.value })}
                    className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1 text-sm text-white"
                  />
                </div>
                <NumberField
                  label="Window (ledgers)"
                  value={form.windowLedgers}
                  onChange={(n) => update({ windowLedgers: n })}
                  min={1}
                  help="~1 day = 17280"
                />
              </div>
              <div>
                <label className="block text-xs text-lattice-muted">Allowlist Address (optional)</label>
                <input
                  type="text"
                  value={form.allowlistAddress}
                  onChange={(e) => update({ allowlistAddress: e.target.value })}
                  placeholder="G... or C..."
                  className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-2 py-1 font-mono text-xs text-white placeholder:text-lattice-muted/50"
                />
              </div>
            </div>
          )}

          <button
            onClick={() => setStep("review")}
            disabled={!form.label.trim()}
            className="w-full rounded-md bg-lattice-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-lattice-accent/80 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Review Configuration
          </button>
        </div>
      )}

      {step === "review" && (
        <div className="space-y-5 rounded-lg border border-lattice-border bg-lattice-panel p-5">
          <div className="flex items-start gap-3 rounded-md bg-lattice-warning/10 p-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-lattice-warning" />
            <p className="text-sm text-lattice-warning">
              This will deploy a new smart contract on Stellar Testnet. No real
              funds are involved.
            </p>
          </div>

          <div className="space-y-3 text-sm">
            <Row label="Label" value={form.label} />
            <Row
              label="Auth Mode"
              value={
                form.authMode === "hybrid"
                  ? `Hybrid (${form.minEd25519} Ed25519, ${form.minMldsa} ML-DSA)`
                  : "Post-Quantum Only"
              }
            />
            <Row label="Ed25519 Owner" value={wallet.publicKey ?? "Not connected"} mono />
            <Row
              label="ML-DSA Owner"
              value={activeMlDsa ? `${activeMlDsa.level} (active)` : "None selected"}
            />
            <Row label="Timelock" value={`${form.timelockLedgers} ledgers`} />
            <Row
              label="Proposal Grace"
              value={`${form.proposalGraceLedgers} ledgers`}
            />
            <Row
              label="Guardian"
              value={
                form.guardianEnabled
                  ? `Enabled (threshold: ${form.guardianThreshold}, delay: ${form.guardianDelayLedgers})`
                  : "Disabled"
              }
            />
            {form.addNativePolicy && (
              <Row label="Native XLM Policy" value={`${form.spendLimit} XLM / ${form.windowLedgers} ledgers`} />
            )}
            <Row label="Verifier" value={VERIFIER_CONTRACT_ID} mono />
            <Row
              label="WASM Hash"
              value={VAULT_WASM_HASH.slice(0, 16) + "..."}
              mono
            />
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => setStep("config")}
              className="flex-1 rounded-md border border-lattice-border px-4 py-2 text-sm text-lattice-muted transition-colors hover:text-white"
            >
              Back
            </button>
            <button
              onClick={() => setStep("sign")}
              className="flex-1 rounded-md bg-lattice-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-lattice-accent/80"
            >
              Proceed to Sign
            </button>
          </div>
        </div>
      )}

      {step === "sign" && (
        <div className="space-y-5 rounded-lg border border-lattice-border bg-lattice-panel p-5">
          <div className="flex items-start gap-3 rounded-md bg-lattice-accent/10 p-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-lattice-accent" />
            <div className="text-sm text-lattice-muted">
              {wallet.source === "none" ? (
                <p>Connect your Freighter wallet or generate a demo keypair to deploy.</p>
              ) : (
                <p>
                  Connected as{" "}
                  <span className="font-mono text-white">
                    {wallet.publicKey?.slice(0, 8)}...
                  </span>{" "}
                  via {wallet.source === "freighter" ? "Freighter" : "Demo Keypair"}.
                  Click Deploy to sign and submit.
                </p>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-lattice-danger/30 bg-lattice-danger/10 p-3">
              <p className="text-sm text-lattice-danger">{error}</p>
            </div>
          )}

          {txHash && deployedContractId && (
            <div className="rounded-md border border-lattice-success/30 bg-lattice-success/10 p-3">
              <p className="text-sm text-lattice-success">Vault deployed successfully!</p>
              <a
                href={`https://stellar.expert/explorer/testnet/tx/${txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 flex items-center gap-1 text-xs text-lattice-accent hover:underline"
              >
                View on StellarExpert <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={() => setStep("review")}
              disabled={deploying}
              className="flex-1 rounded-md border border-lattice-border px-4 py-2 text-sm text-lattice-muted transition-colors hover:text-white disabled:opacity-50"
            >
              Back
            </button>
            <button
              onClick={handleDeploy}
              disabled={deploying || wallet.source === "none"}
              className="flex flex-1 items-center justify-center gap-2 rounded-md bg-lattice-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-lattice-accent/80 disabled:opacity-50"
            >
              {deploying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deploying...
                </>
              ) : (
                <>
                  <Shield className="h-4 w-4" />
                  Deploy Vault
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex justify-between">
      <span className="text-lattice-muted">{label}</span>
      <span className={`text-white ${mono ? "font-mono text-xs" : ""}`}>
        {value}
      </span>
    </div>
  );
}
