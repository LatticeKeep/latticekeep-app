"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Shield, Loader2 } from "lucide-react";
import { validateContractId } from "@/lib/validation";

export function RegisterVaultForm() {
  const router = useRouter();
  const [contractId, setContractId] = useState("");
  const [label, setLabel] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isValid = validateContractId(contractId) && label.trim().length > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/vaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contractId, label }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to register vault");
      }

      router.push(`/dashboard/vaults/${contractId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm text-lattice-muted">Contract ID</label>
        <input
          type="text"
          value={contractId}
          onChange={(e) => setContractId(e.target.value)}
          placeholder="CABC...XYZ"
          className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-3 py-2 font-mono text-sm text-white placeholder:text-lattice-muted/50 focus:border-lattice-accent focus:outline-none"
        />
        {contractId && !validateContractId(contractId) && (
          <p className="mt-1 text-xs text-lattice-danger">
            Invalid contract ID (must start with C, 56 characters)
          </p>
        )}
      </div>

      <div>
        <label className="block text-sm text-lattice-muted">Label</label>
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="My Vault"
          className="mt-1 w-full rounded-md border border-lattice-border bg-lattice-dark px-3 py-2 text-sm text-white placeholder:text-lattice-muted/50 focus:border-lattice-accent focus:outline-none"
        />
      </div>

      {error && (
        <div className="rounded-md border border-lattice-danger/30 bg-lattice-danger/10 p-3">
          <p className="text-sm text-lattice-danger">{error}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={!isValid || submitting}
        className="flex w-full items-center justify-center gap-2 rounded-md bg-lattice-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-lattice-accent/80 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Shield className="h-4 w-4" />
        )}
        {submitting ? "Registering..." : "Register Vault"}
      </button>
    </form>
  );
}
