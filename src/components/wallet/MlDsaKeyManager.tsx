"use client";

import { useState, useRef, useCallback } from "react";
import {
  Key,
  Download,
  Upload,
  Trash2,
  AlertTriangle,
  X,
  CheckCircle,
} from "lucide-react";
import { useWallet } from "./WalletProvider";
import type { MlDsaLevel, EncryptedKeystore } from "@latticekeep/sdk";
import {
  encryptMlDsaKeystore,
  decryptMlDsaKeystore,
} from "@latticekeep/sdk";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function MlDsaKeyManager({ onClose }: { onClose: () => void }) {
  const wallet = useWallet();
  const [generating, setGenerating] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState<MlDsaLevel>("ML-DSA-65");
  const [exportPassword, setExportPassword] = useState("");
  const [importPassword, setImportPassword] = useState("");
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleGenerate = useCallback(async () => {
    setGenerating(true);
    setError(null);
    try {
      const kp = wallet.addMlDsaKeypair(selectedLevel);
      setSuccess(`Generated ${kp.level} keypair: ${toHex(kp.publicKeyHash).slice(0, 16)}...`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  }, [wallet, selectedLevel]);

  const handleExport = useCallback(async (index: number) => {
    const kp = wallet.mldsaKeypairs[index];
    if (!kp || !exportPassword) return;
    setExporting(true);
    setError(null);
    try {
      const keystore = await encryptMlDsaKeystore(kp, exportPassword);
      const blob = new Blob([JSON.stringify(keystore, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `latticekeep-${kp.level.toLowerCase()}-${toHex(kp.publicKeyHash).slice(0, 8)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setSuccess("Keystore exported successfully");
      setExportPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }, [wallet.mldsaKeypairs, exportPassword]);

  const handleImportFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !importPassword) return;
    setImporting(true);
    setError(null);
    try {
      const text = await file.text();
      const keystore: EncryptedKeystore = JSON.parse(text);
      const kp = await decryptMlDsaKeystore(keystore, importPassword);
      wallet.importMlDsaKeypair(kp);
      setSuccess(`Imported ${kp.level} keypair: ${toHex(kp.publicKeyHash).slice(0, 16)}...`);
      setImportPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed (wrong password or invalid keystore)");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }, [wallet, importPassword]);

  return (
    <div className="w-96 rounded-lg border border-lattice-border bg-lattice-dark shadow-xl">
      <div className="flex items-center justify-between border-b border-lattice-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Key className="h-4 w-4 text-lattice-accent" />
          <span className="text-sm font-medium text-white">ML-DSA Key Manager</span>
        </div>
        <button onClick={onClose} className="text-lattice-muted hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-lattice-border bg-lattice-warning/5 px-4 py-2">
        <div className="flex gap-2 text-xs text-lattice-warning">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <p>
            Browser JS ML-DSA signing (@noble/post-quantum) is not constant-time, not independently audited, and is NOT hardware or institutional-grade custody. For production use, prefer the <code>latticekeep sign-payload</code> CLI for offline signing.
          </p>
        </div>
      </div>

      <div className="space-y-3 p-4">
        <div>
          <label className="block text-xs text-lattice-muted">Generate New Keypair</label>
          <div className="mt-1 flex gap-2">
            <select
              value={selectedLevel}
              onChange={(e) => setSelectedLevel(e.target.value as MlDsaLevel)}
              className="flex-1 rounded-md border border-lattice-border bg-lattice-panel px-2 py-1 text-xs text-white"
            >
              <option value="ML-DSA-44">ML-DSA-44</option>
              <option value="ML-DSA-65">ML-DSA-65 (default)</option>
              <option value="ML-DSA-87">ML-DSA-87</option>
            </select>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="rounded-md bg-lattice-accent px-3 py-1 text-xs text-white disabled:opacity-50"
            >
              {generating ? "..." : "Generate"}
            </button>
          </div>
        </div>

        {wallet.mldsaKeypairs.length > 0 && (
          <div>
            <label className="block text-xs text-lattice-muted">Active Keys</label>
            <div className="mt-1 space-y-1">
              {wallet.mldsaKeypairs.map((kp, i) => (
                <div
                  key={i}
                  className={`flex items-center justify-between rounded-md border p-2 text-xs ${
                    i === wallet.activeMldsaIndex
                      ? "border-lattice-accent bg-lattice-accent/10"
                      : "border-lattice-border"
                  }`}
                >
                  <button
                    onClick={() => wallet.setActiveMlDsa(i)}
                    className="flex flex-1 items-center gap-2 text-left"
                  >
                    {i === wallet.activeMldsaIndex && (
                      <CheckCircle className="h-3 w-3 text-lattice-accent" />
                    )}
                    <span className="text-white">{kp.level}</span>
                    <span className="font-mono text-lattice-muted">
                      {toHex(kp.publicKeyHash).slice(0, 16)}...
                    </span>
                  </button>
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleExport(i)}
                      disabled={!exportPassword || exporting}
                      className="text-lattice-muted hover:text-white disabled:opacity-30"
                      title="Export encrypted keystore"
                    >
                      <Download className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => wallet.removeMlDsaKeypair(i)}
                      className="text-lattice-muted hover:text-lattice-danger"
                      title="Remove from memory"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs text-lattice-muted">Export Password</label>
          <input
            type="password"
            value={exportPassword}
            onChange={(e) => setExportPassword(e.target.value)}
            placeholder="Password for keystore export"
            className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-panel px-2 py-1 text-xs text-white placeholder:text-lattice-muted/50"
          />
        </div>

        <div>
          <label className="block text-xs text-lattice-muted">Import Encrypted Keystore</label>
          <input
            type="password"
            value={importPassword}
            onChange={(e) => setImportPassword(e.target.value)}
            placeholder="Keystore password"
            className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-panel px-2 py-1 text-xs text-white placeholder:text-lattice-muted/50"
          />
          <div className="mt-1 flex gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleImportFile}
              disabled={!importPassword || importing}
              className="hidden"
              id="keystore-import"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={!importPassword || importing}
              className="flex items-center gap-1 rounded-md border border-lattice-border px-2 py-1 text-xs text-lattice-muted hover:text-white disabled:opacity-30"
            >
              <Upload className="h-3 w-3" />
              {importing ? "Importing..." : "Choose File"}
            </button>
          </div>
        </div>

        {error && (
          <p className="text-xs text-lattice-danger">{error}</p>
        )}
        {success && (
          <p className="text-xs text-lattice-success">{success}</p>
        )}
      </div>
    </div>
  );
}
