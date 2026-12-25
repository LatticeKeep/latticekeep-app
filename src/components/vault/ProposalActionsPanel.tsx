"use client";

import { useState } from "react";
import {
  PenTool,
  Upload,
  Play,
  Send,
  Loader2,
  Copy,
  ExternalLink,
} from "lucide-react";
import { useWallet } from "@/components/wallet/WalletProvider";
import type { Proposal, PartialSignature } from "@/lib/db/schema";
import {
  verifyEd25519,
  verifyMlDsa,
  ed25519PublicKeyBytes,
  computeMlDsaKeyHash,
  signMlDsa,
  encodeMlDsaSignatureData,
  resolveVerifierContext,
  DEFAULT_VERIFIER_CONTEXT,
} from "@latticekeep/sdk";
import { STELLAR_NETWORK_PASSPHRASE, VERIFIER_CONTRACT_ID } from "@/lib/config";
import { getRpcServer } from "@/lib/stellar";
import { TransactionBuilder, Account } from "@stellar/stellar-sdk";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface SimulationResult {
  success: boolean;
  cpuInstructions: number;
  readBytes: number;
  writeBytes: number;
  estimatedFeeStroops: string;
  envelopeBytes: number;
  vaultError?: { code: number; name: string; message: string };
}

export function ProposalActionsPanel({
  proposal,
  signatures,
  onSignatureAdded,
  onSimulated,
  onSubmitted,
}: {
  proposal: Proposal;
  signatures: PartialSignature[];
  onSignatureAdded: () => void;
  onSimulated: (result: SimulationResult) => void;
  onSubmitted: (txHash: string) => void;
}) {
  const wallet = useWallet();
  const [signingEd, setSigningEd] = useState(false);
  const [signingMlDsa, setSigningMlDsa] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cliPayloadHex, setCliPayloadHex] = useState<string | null>(null);
  const [offlineJsonInput, setOfflineJsonInput] = useState("");
  const [importingOffline, setImportingOffline] = useState(false);
  const [submittedHash, setSubmittedHash] = useState<string | null>(null);

  async function postSignature(signerIdHex: string, signerKind: number, sigDataBase64: string, signedVia: string) {
    const res = await fetch(`/api/proposals/${proposal.id}/signatures`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ signerIdHex, signerKind, sigDataBase64, signedVia }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error ?? "Failed to add signature");
    }
  }

  async function handleSignEd25519() {
    if (!wallet.adapter || !wallet.publicKey) return;
    setSigningEd(true);
    setError(null);
    try {
      const payloadHash = Uint8Array.from(Buffer.from(proposal.payloadHashHex, "hex"));
      const sigBytes = await wallet.adapter.signAuthPayload(payloadHash);
      const pubKeyBytes = ed25519PublicKeyBytes(wallet.publicKey);
      const valid = verifyEd25519(pubKeyBytes, payloadHash, sigBytes);
      if (!valid) throw new Error("Ed25519 signature verification failed locally");
      const signerIdHex = toHex(pubKeyBytes);
      await postSignature(signerIdHex, 0, Buffer.from(sigBytes).toString("base64"), wallet.source === "freighter" ? "freighter" : "local-demo");
      onSignatureAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ed25519 signing failed");
    } finally {
      setSigningEd(false);
    }
  }

  async function handleSignMlDsa() {
    const kp = wallet.activeMldsaIndex >= 0 ? wallet.mldsaKeypairs[wallet.activeMldsaIndex] : null;
    if (!kp) {
      setError("No active ML-DSA keypair. Open the ML-DSA Key Manager first.");
      return;
    }
    setSigningMlDsa(true);
    setError(null);
    try {
      let context = DEFAULT_VERIFIER_CONTEXT;
      try {
        const server = getRpcServer();
        const accountInfo = await server.getAccount(wallet.publicKey!);
        const sourceAccount = new Account(wallet.publicKey!, accountInfo.sequenceNumber());
        context = await resolveVerifierContext(server, STELLAR_NETWORK_PASSPHRASE, VERIFIER_CONTRACT_ID, sourceAccount);
      } catch {
        // fall back to default context
      }

      const payloadHash = Uint8Array.from(Buffer.from(proposal.payloadHashHex, "hex"));
      const sigBytes = signMlDsa(kp.level, kp.secretKey, payloadHash, {
        context,
      });
      const valid = verifyMlDsa(kp.level, kp.publicKey, payloadHash, sigBytes, {
        context,
      });
      if (!valid) throw new Error("ML-DSA signature verification failed locally");
      const sigData = encodeMlDsaSignatureData(kp.publicKey, sigBytes);
      const signerIdHex = toHex(computeMlDsaKeyHash(kp.publicKey));
      const signerKind = kp.level === "ML-DSA-44" ? 1 : kp.level === "ML-DSA-65" ? 2 : 3;
      await postSignature(signerIdHex, signerKind, Buffer.from(sigData).toString("base64"), "browser-mldsa");
      onSignatureAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ML-DSA signing failed");
    } finally {
      setSigningMlDsa(false);
    }
  }

  function showOfflineCli() {
    setCliPayloadHex(proposal.payloadHashHex);
  }

  async function handleImportOffline() {
    setImportingOffline(true);
    setError(null);
    try {
      const parsed = JSON.parse(offlineJsonInput) as {
        signerIdHex: string;
        signerKind: number;
        sigDataBase64: string;
        publicKeyHex?: string;
        signatureHex?: string;
      };

      if (parsed.publicKeyHex && parsed.signatureHex) {
        const pk = Uint8Array.from(Buffer.from(parsed.publicKeyHex, "hex"));
        const sig = Uint8Array.from(Buffer.from(parsed.signatureHex, "hex"));
        const payloadHash = Uint8Array.from(Buffer.from(proposal.payloadHashHex, "hex"));
        const level = parsed.signerKind === 1 ? "ML-DSA-44" : parsed.signerKind === 2 ? "ML-DSA-65" : "ML-DSA-87";
        const valid = verifyMlDsa(level as "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87", pk, payloadHash, sig);
        if (!valid) throw new Error("Offline ML-DSA signature failed local verification");
      }

      await postSignature(
        parsed.signerIdHex,
        parsed.signerKind,
        parsed.sigDataBase64,
        "offline-cli",
      );
      onSignatureAdded();
      setOfflineJsonInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import offline signature");
    } finally {
      setImportingOffline(false);
    }
  }

  async function handleSimulate() {
    setSimulating(true);
    setError(null);
    try {
      const res = await fetch(`/api/proposals/${proposal.id}/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useDummyPass: signatures.length === 0 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Simulation failed");
      onSimulated(data.simulation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation failed");
    } finally {
      setSimulating(false);
    }
  }

  async function handleSubmit() {
    if (!wallet.adapter || !wallet.publicKey) return;
    setSubmitting(true);
    setError(null);
    try {
      const simRes = await fetch(`/api/proposals/${proposal.id}/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useDummyPass: false }),
      });
      const simData = await simRes.json();

      if (!simRes.ok || !simData.simulation?.success) {
        const simResult = simData.simulation as SimulationResult | undefined;
        if (simResult) onSimulated(simResult);
        throw new Error(
          simResult?.vaultError
            ? `Simulation failed: ${simResult.vaultError.name} (${simResult.vaultError.code})`
            : simData.error ?? "Simulation failed",
        );
      }

      onSimulated(simData.simulation);

      const assembledTxXdr = simData.assembledTxXdr as string;
      if (!assembledTxXdr) {
        throw new Error("No assembled transaction from simulation");
      }

      const signedXdr = await wallet.adapter.signTransaction(assembledTxXdr, STELLAR_NETWORK_PASSPHRASE);

      const server = getRpcServer();
      const signedTx = TransactionBuilder.fromXDR(signedXdr, STELLAR_NETWORK_PASSPHRASE);
      const response = await server.sendTransaction(signedTx);

      if (response.status === "ERROR") {
        throw new Error("Transaction submission rejected by RPC");
      }

      let txResult = await server.getTransaction(response.hash);
      let attempts = 0;
      while (txResult.status === "NOT_FOUND" && attempts < 30) {
        await new Promise((r) => setTimeout(r, 2000));
        txResult = await server.getTransaction(response.hash);
        attempts++;
      }

      if (txResult.status !== "SUCCESS") {
        await fetch(`/api/proposals/${proposal.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "failed" }),
        }).catch(() => {});
        throw new Error(`Transaction failed: ${txResult.status}`);
      }

      await fetch(`/api/proposals/${proposal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "submitted", txHash: response.hash }),
      }).catch(() => {});

      await fetch(`/api/vaults/${proposal.vaultId}/sync`, { method: "POST" }).catch(() => {});

      setSubmittedHash(response.hash);
      onSubmitted(response.hash);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          onClick={handleSignEd25519}
          disabled={signingEd || !wallet.adapter || proposal.status !== "collecting"}
          className="flex items-center gap-1.5 rounded-md bg-lattice-panel border border-lattice-border px-3 py-1.5 text-xs text-lattice-muted hover:text-white disabled:opacity-30"
        >
          {signingEd ? <Loader2 className="h-3 w-3 animate-spin" /> : <PenTool className="h-3 w-3" />}
          Sign Ed25519
        </button>

        <button
          onClick={handleSignMlDsa}
          disabled={signingMlDsa || wallet.activeMldsaIndex < 0 || proposal.status !== "collecting"}
          className="flex items-center gap-1.5 rounded-md bg-lattice-panel border border-lattice-border px-3 py-1.5 text-xs text-lattice-muted hover:text-white disabled:opacity-30"
        >
          {signingMlDsa ? <Loader2 className="h-3 w-3 animate-spin" /> : <PenTool className="h-3 w-3" />}
          Sign ML-DSA (Browser)
        </button>

        <button
          onClick={showOfflineCli}
          className="flex items-center gap-1.5 rounded-md bg-lattice-panel border border-lattice-border px-3 py-1.5 text-xs text-lattice-muted hover:text-white"
        >
          <Upload className="h-3 w-3" />
          Offline CLI
        </button>

        <button
          onClick={handleSimulate}
          disabled={simulating}
          className="flex items-center gap-1.5 rounded-md bg-lattice-panel border border-lattice-border px-3 py-1.5 text-xs text-lattice-muted hover:text-white disabled:opacity-30"
        >
          {simulating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
          Simulate (Two-Pass)
        </button>

        <button
          onClick={handleSubmit}
          disabled={submitting || !wallet.adapter || proposal.status !== "collecting" || signatures.length === 0}
          className="flex items-center gap-1.5 rounded-md bg-lattice-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-30"
        >
          {submitting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
          Submit On-Chain
        </button>
      </div>

      {submittedHash && (
        <div className="flex items-center gap-2 rounded-md border border-lattice-success/30 bg-lattice-success/5 p-2">
          <a
            href={`https://stellar.expert/explorer/testnet/tx/${submittedHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-xs text-lattice-accent hover:underline"
          >
            View on StellarExpert <ExternalLink className="h-3 w-3" />
          </a>
          <span className="font-mono text-xs text-lattice-muted">{submittedHash.slice(0, 16)}...</span>
        </div>
      )}

      {cliPayloadHex && (
        <div className="rounded-md border border-lattice-border bg-lattice-dark p-3">
          <p className="text-xs text-lattice-muted">Copy this command to sign offline:</p>
          <div className="mt-1 flex items-start gap-2">
            <code className="flex-1 break-all text-xs text-white">
              latticekeep sign-payload --file keystore.json --password-env LATTICEKEEP_KEYSTORE_PASSWORD --payload-hex {cliPayloadHex}
            </code>
            <button
              onClick={() => navigator.clipboard.writeText(
                `latticekeep sign-payload --file keystore.json --password-env LATTICEKEEP_KEYSTORE_PASSWORD --payload-hex ${cliPayloadHex}`,
              )}
              className="shrink-0 text-lattice-muted hover:text-white"
            >
              <Copy className="h-3 w-3" />
            </button>
          </div>
          <div className="mt-2">
            <label className="block text-xs text-lattice-muted">Paste JSON signature output:</label>
            <textarea
              value={offlineJsonInput}
              onChange={(e) => setOfflineJsonInput(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-panel p-2 font-mono text-xs text-white"
              placeholder='{"signerIdHex":"...","signerKind":2,"sigDataBase64":"..."}'
            />
            <button
              onClick={handleImportOffline}
              disabled={importingOffline || !offlineJsonInput}
              className="mt-1 rounded-md bg-lattice-accent px-2 py-1 text-xs text-white disabled:opacity-30"
            >
              {importingOffline ? "Importing..." : "Import Signature"}
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-lattice-danger">{error}</p>}
    </div>
  );
}

export function SimulationPanel({ result }: { result: SimulationResult | null }) {
  if (!result) return null;

  return (
    <div className={`rounded-lg border p-4 ${
      result.success
        ? "border-lattice-success/30 bg-lattice-success/5"
        : "border-lattice-danger/30 bg-lattice-danger/5"
    }`}>
      <h4 className="text-sm font-medium text-white">
        Simulation: {result.success ? "Success" : "Failed"}
      </h4>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div>
          <p className="text-lattice-muted">CPU Instructions</p>
          <p className="text-white">{result.cpuInstructions.toLocaleString()}</p>
        </div>
        <div>
          <p className="text-lattice-muted">Read Bytes</p>
          <p className="text-white">{result.readBytes.toLocaleString()}</p>
        </div>
        <div>
          <p className="text-lattice-muted">Write Bytes</p>
          <p className="text-white">{result.writeBytes.toLocaleString()}</p>
        </div>
        <div>
          <p className="text-lattice-muted">Est. Fee</p>
          <p className="text-white">{result.estimatedFeeStroops} stroops</p>
        </div>
      </div>
      {result.vaultError && (
        <div className="mt-2 rounded-md bg-lattice-danger/10 p-2">
          <p className="text-xs text-lattice-danger">
            Error {result.vaultError.code}: {result.vaultError.name}
          </p>
          <p className="mt-1 text-xs text-lattice-muted">{result.vaultError.message}</p>
        </div>
      )}
    </div>
  );
}
