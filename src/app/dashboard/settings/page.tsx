"use client";

import { useState } from "react";
import { Settings, Copy, CheckCircle, ExternalLink } from "lucide-react";
import {
  STELLAR_RPC_URL,
  VERIFIER_CONTRACT_ID,
  VAULT_WASM_HASH,
  MLDSA_CONTEXT,
  STELLAR_NETWORK_PASSPHRASE,
} from "@/lib/config";

function ConfigRow({
  label,
  value,
  link,
}: {
  label: string;
  value: string;
  link?: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex items-center justify-between border-b border-lattice-border py-3 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-lattice-muted">{label}</p>
        <p className="mt-0.5 truncate font-mono text-xs text-white">{value}</p>
      </div>
      <div className="flex items-center gap-2 pl-4">
        <button
          onClick={() => {
            navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="text-lattice-muted transition-colors hover:text-white"
        >
          {copied ? (
            <CheckCircle className="h-4 w-4 text-lattice-success" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </button>
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="text-lattice-muted transition-colors hover:text-white"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Settings</h1>
        <p className="text-sm text-lattice-muted">
          Network configuration and contract references
        </p>
      </div>

      <div className="rounded-lg border border-lattice-border bg-lattice-panel p-5">
        <div className="mb-4 flex items-center gap-2">
          <Settings className="h-5 w-5 text-lattice-accent" />
          <h2 className="text-lg font-medium text-white">
            Network Configuration
          </h2>
        </div>

        <ConfigRow
          label="Network Passphrase"
          value={STELLAR_NETWORK_PASSPHRASE}
        />
        <ConfigRow
          label="Soroban RPC URL"
          value={STELLAR_RPC_URL}
          link={STELLAR_RPC_URL}
        />
        <ConfigRow
          label="Verifier Contract ID"
          value={VERIFIER_CONTRACT_ID}
        />
        <ConfigRow label="Vault WASM Hash" value={VAULT_WASM_HASH} />
        <ConfigRow label="ML-DSA Context" value={MLDSA_CONTEXT} />
      </div>

      <div className="rounded-lg border border-lattice-border bg-lattice-panel p-5">
        <h2 className="mb-3 text-lg font-medium text-white">About</h2>
        <div className="space-y-2 text-sm text-lattice-muted">
          <p>
            LatticeKeep is an open-source post-quantum smart account dashboard
            for the Stellar network.
          </p>
          <p>
            All operations are restricted to Testnet. No real funds or mainnet
            credentials are used.
          </p>
          <p>
            ML-DSA signing uses <code>@noble/post-quantum</code> (NOT
            constant-time, NOT audited). This is experimental software.
          </p>
        </div>
      </div>
    </div>
  );
}
