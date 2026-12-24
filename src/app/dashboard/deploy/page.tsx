"use client";

import { useState } from "react";
import { Shield, AlertTriangle, Info } from "lucide-react";
import { VERIFIER_CONTRACT_ID, VAULT_WASM_HASH } from "@/lib/config";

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
}

const DEFAULT_FORM: DeployForm = {
  label: "",
  authMode: "hybrid",
  minEd25519: 1,
  minMldsa: 1,
  timelockLedgers: 100,
  proposalGraceLedgers: 500,
  guardianEnabled: false,
  guardianThreshold: 1,
  guardianDelayLedgers: 200,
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
  const [step, setStep] = useState<Step>("config");
  const [form, setForm] = useState<DeployForm>(DEFAULT_FORM);

  const update = (partial: Partial<DeployForm>) =>
    setForm((prev) => ({ ...prev, ...partial }));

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
              <p>
                Connect your Freighter wallet to sign and submit the deployment
                transaction. The initial signer configuration will be derived
                from the connected wallet.
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-4 py-6">
            <Shield className="h-12 w-12 text-lattice-accent/50" />
            <p className="text-sm text-lattice-muted">
              Wallet integration will be available in a future commit.
            </p>
          </div>

          <button
            onClick={() => setStep("config")}
            className="w-full rounded-md border border-lattice-border px-4 py-2 text-sm text-lattice-muted transition-colors hover:text-white"
          >
            Back to Configuration
          </button>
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
