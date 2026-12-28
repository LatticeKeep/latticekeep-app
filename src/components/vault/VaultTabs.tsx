"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Users,
  ShieldCheck,
  Clock,
  Heart,
  Activity,
  Loader2,
  RefreshCw,
  ExternalLink,
  Play,
} from "lucide-react";
import { getRpcServer } from "@/lib/stellar";
import { STELLAR_NETWORK_PASSPHRASE } from "@/lib/config";
import { useWallet } from "@/components/wallet/WalletProvider";
import type { IndexedEvent } from "@/lib/db/schema";
import { Account } from "@stellar/stellar-sdk";
import { HybridVaultClient } from "@latticekeep/sdk";
import type {
  VaultConfig,
  SignerRecord,
  AssetPolicy,
  SpendWindowState,
  ProposalRecord,
  RecoveryRecord,
} from "@latticekeep/sdk";

type TabId = "signers" | "timelock" | "recovery" | "events";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function VaultTabs({ vaultId }: { vaultId: string }) {
  const [tab, setTab] = useState<TabId>("signers");

  return (
    <div>
      <div className="flex gap-1 border-b border-lattice-border pb-2">
        {([
          { id: "signers" as const, label: "Signers & Policy", icon: Users },
          { id: "timelock" as const, label: "Timelock & Governance", icon: Clock },
          { id: "recovery" as const, label: "Recovery", icon: Heart },
          { id: "events" as const, label: "Events", icon: Activity },
        ]).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 rounded-t-md px-3 py-1.5 text-xs transition-colors ${
              tab === id
                ? "bg-lattice-panel text-white"
                : "text-lattice-muted hover:text-white"
            }`}
          >
            <Icon className="h-3 w-3" />
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {tab === "signers" && <SignersTab vaultId={vaultId} />}
        {tab === "timelock" && <TimelockTab vaultId={vaultId} />}
        {tab === "recovery" && <RecoveryTab vaultId={vaultId} />}
        {tab === "events" && <EventsTab vaultId={vaultId} />}
      </div>
    </div>
  );
}

function useVaultClient(vaultId: string) {
  const server = getRpcServer();
  return new HybridVaultClient({
    contractId: vaultId,
    server,
    networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
  });
}

function useSourceAccount() {
  const wallet = useWallet();
  const [account, setAccount] = useState<Account | null>(null);

  useEffect(() => {
    if (!wallet.publicKey) return;
    const server = getRpcServer();
    server.getAccount(wallet.publicKey)
      .then((info) => setAccount(new Account(wallet.publicKey!, info.sequenceNumber())))
      .catch(() => {});
  }, [wallet.publicKey]);

  return account;
}

const SIGNER_KIND_LABELS: Record<number, string> = {
  0: "Ed25519",
  1: "ML-DSA-44",
  2: "ML-DSA-65",
  3: "ML-DSA-87",
};

const SIGNER_ROLE_LABELS: Record<number, string> = {
  0: "Owner",
  1: "Guardian",
};

function SignersTab({ vaultId }: { vaultId: string }) {
  const client = useVaultClient(vaultId);
  const sourceAccount = useSourceAccount();
  const [config, setConfig] = useState<VaultConfig | null>(null);
  const [signers, setSigners] = useState<SignerRecord[]>([]);
  const [nativePolicy, setNativePolicy] = useState<AssetPolicy | null>(null);
  const [spendUsage, setSpendUsage] = useState<SpendWindowState | null>(null);
  const [loading, setLoading] = useState(true);
  const [allowlistCheck, setAllowlistCheck] = useState("");
  const [allowlistResult, setAllowlistResult] = useState<boolean | null>(null);

  useEffect(() => {
    if (!sourceAccount) return;
    setLoading(true);
    Promise.all([
      client.getConfig(sourceAccount),
      client.listSigners(sourceAccount),
      client.getAssetPolicy(sourceAccount, "native").catch(() => null),
      client.getSpendUsage(sourceAccount, "native").catch(() => null),
    ])
      .then(([cfg, sigs, policy, usage]) => {
        setConfig(cfg);
        setSigners(sigs);
        setNativePolicy(policy);
        setSpendUsage(usage);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceAccount, vaultId]);

  async function checkAllowlist() {
    if (!sourceAccount || !allowlistCheck) return;
    try {
      const result = await client.isAllowlisted(sourceAccount, "native", allowlistCheck);
      setAllowlistResult(result);
    } catch {
      setAllowlistResult(false);
    }
  }

  if (loading) return <LoadingState />;
  if (!sourceAccount) return <ConnectWalletPrompt />;

  return (
    <div className="space-y-4">
      {config && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4">
          <h4 className="text-sm font-medium text-white">Auth Mode</h4>
          <p className="mt-1 text-xs text-lattice-muted">
            {config.authMode.tag === "HybridRequired"
              ? `Hybrid: ${config.authMode.config.minEd25519} Ed25519 + ${config.authMode.config.minMldsa} ML-DSA`
              : `Post-Quantum Only: ${config.authMode.config.minMldsa} ML-DSA`}
          </p>
        </div>
      )}

      <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4">
        <h4 className="text-sm font-medium text-white">Registered Signers ({signers.length})</h4>
        <div className="mt-2 space-y-2">
          {signers.map((s, i) => (
            <div key={i} className="flex items-center justify-between rounded-md bg-lattice-dark p-2">
              <div>
                <p className="font-mono text-xs text-white">{toHex(s.id).slice(0, 32)}...</p>
                <p className="text-xs text-lattice-muted">
                  {SIGNER_KIND_LABELS[s.kind] ?? "Unknown"} / {SIGNER_ROLE_LABELS[s.role] ?? "Unknown"}
                </p>
              </div>
              <span className="text-xs text-lattice-muted">Ledger {s.addedLedger}</span>
            </div>
          ))}
        </div>
      </div>

      {nativePolicy && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4">
          <h4 className="text-sm font-medium text-white">Native XLM Policy</h4>
          <div className="mt-2 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-lattice-muted">Limit</span>
              <span className="text-white">{(Number(nativePolicy.limit) / 10_000_000).toFixed(7)} XLM</span>
            </div>
            <div className="flex justify-between">
              <span className="text-lattice-muted">Window</span>
              <span className="text-white">{nativePolicy.windowLedgers} ledgers</span>
            </div>
            <div className="flex justify-between">
              <span className="text-lattice-muted">Allowlist</span>
              <span className="text-white">{nativePolicy.allowlistEnabled ? "Enabled" : "Disabled"}</span>
            </div>
            {spendUsage && (
              <div>
                <div className="flex justify-between">
                  <span className="text-lattice-muted">Spent This Window</span>
                  <span className="text-white">
                    {(Number(spendUsage.spent) / 10_000_000).toFixed(7)} / {(Number(nativePolicy.limit) / 10_000_000).toFixed(7)} XLM
                  </span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-lattice-dark">
                  <div
                    className="h-2 rounded-full bg-lattice-accent"
                    style={{ width: `${Math.min(100, Number(spendUsage.spent) * 100 / Number(nativePolicy.limit))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {nativePolicy.allowlistEnabled && (
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={allowlistCheck}
                onChange={(e) => { setAllowlistCheck(e.target.value); setAllowlistResult(null); }}
                placeholder="Check address..."
                className="flex-1 rounded-md border border-lattice-border bg-lattice-dark px-2 py-1 font-mono text-xs text-white placeholder:text-lattice-muted/50"
              />
              <button
                onClick={checkAllowlist}
                className="rounded-md bg-lattice-accent px-2 py-1 text-xs text-white"
              >
                Check
              </button>
              {allowlistResult !== null && (
                <span className={`text-xs ${allowlistResult ? "text-lattice-success" : "text-lattice-danger"}`}>
                  {allowlistResult ? "Allowed" : "Not allowed"}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TimelockTab({ vaultId }: { vaultId: string }) {
  const client = useVaultClient(vaultId);
  const sourceAccount = useSourceAccount();
  const wallet = useWallet();
  const [config, setConfig] = useState<VaultConfig | null>(null);
  const [proposals, setProposals] = useState<ProposalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [executing, setExecuting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sourceAccount) return;
    setLoading(true);
    client.getConfig(sourceAccount)
      .then(async (cfg) => {
        setConfig(cfg);
        const props: ProposalRecord[] = [];
        for (let i = 0n; i < cfg.nextProposalId; i++) {
          try {
            const p = await client.getProposal(sourceAccount, i);
            props.push(p);
          } catch {
            break;
          }
        }
        setProposals(props);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceAccount, vaultId]);

  async function handleExecute(proposalId: bigint) {
    if (!wallet.adapter || !wallet.publicKey) return;
    setExecuting(proposalId.toString());
    setError(null);
    try {
      const server = getRpcServer();
      const op = client.buildExecuteProposalOperation(proposalId);
      const accountInfo = await server.getAccount(wallet.publicKey);
      const { TransactionBuilder } = await import("@stellar/stellar-sdk");
      const tx = new TransactionBuilder(new Account(wallet.publicKey, accountInfo.sequenceNumber()), {
        fee: "10000000",
        networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
      }).addOperation(op).setTimeout(300).build();

      const signedXdr = await wallet.adapter.signTransaction(tx.toXDR(), STELLAR_NETWORK_PASSPHRASE);
      const signedTx = TransactionBuilder.fromXDR(signedXdr, STELLAR_NETWORK_PASSPHRASE);
      const response = await server.sendTransaction(signedTx);

      let txResult = await server.getTransaction(response.hash);
      let attempts = 0;
      while (txResult.status === "NOT_FOUND" && attempts < 30) {
        await new Promise((r) => setTimeout(r, 2000));
        txResult = await server.getTransaction(response.hash);
        attempts++;
      }

      if (txResult.status !== "SUCCESS") {
        throw new Error(`Execution failed: ${txResult.status}`);
      }

      await fetch(`/api/vaults/${vaultId}/sync`, { method: "POST" }).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Execution failed");
    } finally {
      setExecuting(null);
    }
  }

  if (loading) return <LoadingState />;
  if (!sourceAccount) return <ConnectWalletPrompt />;

  return (
    <div className="space-y-4">
      {config && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4 text-xs">
          <div className="flex justify-between">
            <span className="text-lattice-muted">Timelock</span>
            <span className="text-white">{config.timelockLedgers} ledgers</span>
          </div>
          <div className="flex justify-between">
            <span className="text-lattice-muted">Proposal Grace</span>
            <span className="text-white">{config.proposalGraceLedgers} ledgers</span>
          </div>
          <div className="flex justify-between">
            <span className="text-lattice-muted">Next Proposal ID</span>
            <span className="text-white">{config.nextProposalId.toString()}</span>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {proposals.map((p) => (
          <div key={p.id.toString()} className="rounded-lg border border-lattice-border bg-lattice-panel p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-white">Proposal #{p.id.toString()}</p>
                <p className="text-xs text-lattice-muted">{p.action.tag}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs ${
                p.status === 0 ? "bg-lattice-warning/10 text-lattice-warning"
                  : p.status === 1 ? "bg-lattice-success/10 text-lattice-success"
                    : "bg-lattice-muted/10 text-lattice-muted"
              }`}>
                {p.status === 0 ? "Pending" : p.status === 1 ? "Executed" : "Cancelled"}
              </span>
            </div>
            <div className="mt-2 text-xs text-lattice-muted">
              Execute after ledger: {p.executeAfterLedger} | Expires: {p.expiresAtLedger}
            </div>
            {p.status === 0 && (
              <button
                onClick={() => handleExecute(p.id)}
                disabled={executing !== null}
                className="mt-2 flex items-center gap-1 rounded-md bg-lattice-accent px-2 py-1 text-xs text-white disabled:opacity-30"
              >
                {executing === p.id.toString() ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                Execute Proposal
              </button>
            )}
          </div>
        ))}
        {proposals.length === 0 && (
          <p className="text-sm text-lattice-muted">No on-chain proposals found.</p>
        )}
      </div>

      {error && <p className="text-xs text-lattice-danger">{error}</p>}
    </div>
  );
}

function RecoveryTab({ vaultId }: { vaultId: string }) {
  const client = useVaultClient(vaultId);
  const sourceAccount = useSourceAccount();
  const wallet = useWallet();
  const [config, setConfig] = useState<VaultConfig | null>(null);
  const [recoveries, setRecoveries] = useState<RecoveryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [executing, setExecuting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sourceAccount) return;
    setLoading(true);
    client.getConfig(sourceAccount)
      .then(async (cfg) => {
        setConfig(cfg);
        const recs: RecoveryRecord[] = [];
        for (let i = 0n; i < cfg.nextRecoveryId; i++) {
          try {
            const r = await client.getRecovery(sourceAccount, i);
            recs.push(r);
          } catch {
            break;
          }
        }
        setRecoveries(recs);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceAccount, vaultId]);

  async function handleExecuteRecovery(recoveryId: bigint) {
    if (!wallet.adapter || !wallet.publicKey) return;
    setExecuting(recoveryId.toString());
    setError(null);
    try {
      const server = getRpcServer();
      const op = client.buildExecuteRecoveryOperation(recoveryId);
      const accountInfo = await server.getAccount(wallet.publicKey);
      const { TransactionBuilder } = await import("@stellar/stellar-sdk");
      const tx = new TransactionBuilder(new Account(wallet.publicKey, accountInfo.sequenceNumber()), {
        fee: "10000000",
        networkPassphrase: STELLAR_NETWORK_PASSPHRASE,
      }).addOperation(op).setTimeout(300).build();

      const signedXdr = await wallet.adapter.signTransaction(tx.toXDR(), STELLAR_NETWORK_PASSPHRASE);
      const signedTx = TransactionBuilder.fromXDR(signedXdr, STELLAR_NETWORK_PASSPHRASE);
      const response = await server.sendTransaction(signedTx);

      let txResult = await server.getTransaction(response.hash);
      let attempts = 0;
      while (txResult.status === "NOT_FOUND" && attempts < 30) {
        await new Promise((r) => setTimeout(r, 2000));
        txResult = await server.getTransaction(response.hash);
        attempts++;
      }

      if (txResult.status !== "SUCCESS") {
        throw new Error(`Recovery execution failed: ${txResult.status}`);
      }

      await fetch(`/api/vaults/${vaultId}/sync`, { method: "POST" }).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery execution failed");
    } finally {
      setExecuting(null);
    }
  }

  if (loading) return <LoadingState />;
  if (!sourceAccount) return <ConnectWalletPrompt />;

  return (
    <div className="space-y-4">
      {config && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4 text-xs">
          <div className="flex justify-between">
            <span className="text-lattice-muted">Guardian Enabled</span>
            <span className="text-white">{config.guardianConfig.enabled ? "Yes" : "No"}</span>
          </div>
          {config.guardianConfig.enabled && (
            <>
              <div className="flex justify-between">
                <span className="text-lattice-muted">Guardian Threshold</span>
                <span className="text-white">{config.guardianConfig.threshold}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-lattice-muted">Guardian Delay</span>
                <span className="text-white">{config.guardianConfig.delayLedgers} ledgers</span>
              </div>
            </>
          )}
          <div className="flex justify-between">
            <span className="text-lattice-muted">Next Recovery ID</span>
            <span className="text-white">{config.nextRecoveryId.toString()}</span>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {recoveries.map((r) => (
          <div key={r.id.toString()} className="rounded-lg border border-lattice-border bg-lattice-panel p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-white">Recovery #{r.id.toString()}</p>
              <span className={`rounded-full px-2 py-0.5 text-xs ${
                r.status === 0 ? "bg-lattice-warning/10 text-lattice-warning"
                  : r.status === 1 ? "bg-lattice-success/10 text-lattice-success"
                    : "bg-lattice-muted/10 text-lattice-muted"
              }`}>
                {r.status === 0 ? "Pending" : r.status === 1 ? "Executed" : "Cancelled"}
              </span>
            </div>
            <div className="mt-2 text-xs text-lattice-muted">
              Execute after ledger: {r.executeAfterLedger} | Expires: {r.expiresAtLedger}
            </div>
            {r.status === 0 && (
              <button
                onClick={() => handleExecuteRecovery(r.id)}
                disabled={executing !== null}
                className="mt-2 flex items-center gap-1 rounded-md bg-lattice-accent px-2 py-1 text-xs text-white disabled:opacity-30"
              >
                {executing === r.id.toString() ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                Execute Recovery
              </button>
            )}
          </div>
        ))}
        {recoveries.length === 0 && (
          <p className="text-sm text-lattice-muted">No on-chain recoveries found.</p>
        )}
      </div>

      {error && <p className="text-xs text-lattice-danger">{error}</p>}
    </div>
  );
}

function EventsTab({ vaultId }: { vaultId: string }) {
  const [events, setEvents] = useState<IndexedEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncUnavailable, setSyncUnavailable] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/vaults/${vaultId}/events`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setEvents(data);
      }
    } catch {
      // non-critical
    } finally {
      setLoading(false);
    }
  }, [vaultId]);

  useEffect(() => {
    loadAndCheckSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultId]);

  async function loadAndCheckSync() {
    try {
      const res = await fetch(`/api/vaults/${vaultId}/sync`, { method: "POST" });
      if (res.status === 403) {
        setSyncUnavailable(true);
      }
    } catch {
      // non-critical
    }
    await loadEvents();
  }

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium text-white">Indexed Events</h4>
        {syncUnavailable ? (
          <span className="flex items-center gap-1 rounded-md border border-lattice-border px-2 py-1 text-xs text-lattice-muted opacity-50" title="Manual sync is unavailable pending authentication">
            <RefreshCw className="h-3 w-3" />
            Sync Unavailable
          </span>
        ) : (
          <button
            onClick={loadAndCheckSync}
            disabled={loading}
            className="flex items-center gap-1 rounded-md border border-lattice-border px-2 py-1 text-xs text-lattice-muted hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Loading..." : "Sync Now"}
          </button>
        )}
      </div>

      {events.length === 0 ? (
        <p className="text-sm text-lattice-muted">No events indexed yet.</p>
      ) : (
        <div className="space-y-2">
          {events.map((event) => (
            <div key={event.id} className="flex items-center justify-between rounded-lg border border-lattice-border bg-lattice-panel p-3">
              <div>
                <p className="text-sm font-medium text-white">{event.eventType}</p>
                <p className="text-xs text-lattice-muted">
                  Ledger {event.ledger.toLocaleString()} | {event.ledgerClosedAt}
                </p>
              </div>
              <a
                href={`https://stellar.expert/explorer/testnet/tx/${event.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-xs text-lattice-accent hover:underline"
              >
                {event.txHash.slice(0, 8)}...
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex items-center justify-center py-8">
      <Loader2 className="h-5 w-5 animate-spin text-lattice-muted" />
    </div>
  );
}

function ConnectWalletPrompt() {
  return (
    <div className="rounded-lg border border-lattice-border bg-lattice-panel p-6 text-center">
      <ShieldCheck className="mx-auto h-8 w-8 text-lattice-muted" />
      <p className="mt-2 text-sm text-lattice-muted">
        Connect a wallet to view live on-chain state.
      </p>
    </div>
  );
}
