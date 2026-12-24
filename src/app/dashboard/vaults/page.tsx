"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shield, Plus, ExternalLink } from "lucide-react";
import type { Vault } from "@/lib/db/schema";

export default function VaultsPage() {
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/vaults")
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error ?? "Failed to fetch vaults");
        }
        return res.json();
      })
      .then(setVaults)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white">Vaults</h1>
          <p className="text-sm text-lattice-muted">
            Registered post-quantum smart accounts
          </p>
        </div>
        <Link
          href="/dashboard/deploy"
          className="flex items-center gap-2 rounded-md bg-lattice-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-lattice-accent/80"
        >
          <Plus className="h-4 w-4" />
          Deploy New
        </Link>
      </div>

      {loading && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-8 text-center">
          <p className="text-sm text-lattice-muted">Loading vaults...</p>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-lattice-danger/30 bg-lattice-danger/10 p-4">
          <p className="text-sm text-lattice-danger">{error}</p>
        </div>
      )}

      {!loading && !error && vaults.length === 0 && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-8 text-center">
          <Shield className="mx-auto h-10 w-10 text-lattice-muted" />
          <p className="mt-3 text-sm text-lattice-muted">
            No vaults registered yet. Deploy or register one to get started.
          </p>
        </div>
      )}

      {vaults.length > 0 && (
        <div className="space-y-3">
          {vaults.map((vault) => (
            <Link
              key={vault.contractId}
              href={`/dashboard/vaults/${vault.contractId}`}
              className="flex items-center justify-between rounded-lg border border-lattice-border bg-lattice-panel p-4 transition-colors hover:border-lattice-accent/40"
            >
              <div className="flex items-center gap-3">
                <Shield className="h-5 w-5 text-lattice-accent" />
                <div>
                  <p className="text-sm font-medium text-white">
                    {vault.label}
                  </p>
                  <p className="font-mono text-xs text-lattice-muted">
                    {vault.contractId.slice(0, 8)}...{vault.contractId.slice(-4)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-lattice-success/10 px-2 py-0.5 text-xs text-lattice-success">
                  {vault.network}
                </span>
                <ExternalLink className="h-4 w-4 text-lattice-muted" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
