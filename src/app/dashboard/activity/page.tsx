"use client";

import { useEffect, useState } from "react";
import { Activity, ArrowRight, Hash } from "lucide-react";
import type { Vault } from "@/lib/db/schema";
import type { IndexedEvent } from "@/lib/db/schema";

export default function ActivityPage() {
  const [vaults, setVaults] = useState<Vault[]>([]);
  const [selectedVault, setSelectedVault] = useState<string | null>(null);
  const [events, setEvents] = useState<IndexedEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/vaults")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setVaults(data);
          if (data.length > 0) {
            setSelectedVault(data[0]!.contractId);
          }
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedVault) return;
    setLoading(true);
    fetch(`/api/vaults/${selectedVault}/events`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setEvents(data);
        }
      })
      .finally(() => setLoading(false));
  }, [selectedVault]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Activity Log</h1>
        <p className="text-sm text-lattice-muted">
          On-chain events indexed from registered vaults
        </p>
      </div>

      {vaults.length > 1 && (
        <select
          value={selectedVault ?? ""}
          onChange={(e) => setSelectedVault(e.target.value)}
          className="rounded-md border border-lattice-border bg-lattice-panel px-3 py-2 text-sm text-white focus:border-lattice-accent focus:outline-none"
        >
          {vaults.map((v) => (
            <option key={v.contractId} value={v.contractId}>
              {v.label} ({v.contractId.slice(0, 8)}...)
            </option>
          ))}
        </select>
      )}

      {loading && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-8 text-center">
          <p className="text-sm text-lattice-muted">Loading events...</p>
        </div>
      )}

      {!loading && events.length === 0 && (
        <div className="rounded-lg border border-lattice-border bg-lattice-panel p-8 text-center">
          <Activity className="mx-auto h-10 w-10 text-lattice-muted" />
          <p className="mt-3 text-sm text-lattice-muted">
            {vaults.length === 0
              ? "Register a vault to see on-chain activity."
              : "No events indexed yet. Events are synced daily via cron."}
          </p>
        </div>
      )}

      {events.length > 0 && (
        <div className="space-y-2">
          {events.map((event) => (
            <div
              key={event.id}
              className="flex items-center justify-between rounded-lg border border-lattice-border bg-lattice-panel p-4"
            >
              <div className="flex items-center gap-3">
                <div className="rounded-md bg-lattice-accent/10 p-2">
                  <ArrowRight className="h-4 w-4 text-lattice-accent" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">
                    {event.eventType}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-lattice-muted">
                    <Hash className="h-3 w-3" />
                    <span>Ledger {event.ledger.toLocaleString()}</span>
                    <span>&middot;</span>
                    <span>{event.ledgerClosedAt}</span>
                  </div>
                </div>
              </div>
              <span className="font-mono text-xs text-lattice-muted">
                {event.txHash.slice(0, 8)}...
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
