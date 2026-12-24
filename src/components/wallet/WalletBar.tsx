"use client";

import { useState } from "react";
import { Wallet, Key, Droplets, LogOut, ChevronDown } from "lucide-react";
import { useWallet } from "./WalletProvider";
import { MlDsaKeyManager } from "./MlDsaKeyManager";

export function WalletBar() {
  const wallet = useWallet();
  const [showMlDsa, setShowMlDsa] = useState(false);

  if (wallet.source === "none") {
    return (
      <div className="flex items-center gap-2">
        <button
          onClick={wallet.connectFreighter}
          disabled={wallet.connecting}
          className="flex items-center gap-1.5 rounded-md bg-lattice-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-lattice-accent/80 disabled:opacity-50"
        >
          <Wallet className="h-3 w-3" />
          {wallet.connecting ? "Connecting..." : "Connect Freighter"}
        </button>
        <button
          onClick={wallet.generateDemoKeypair}
          disabled={wallet.connecting}
          className="flex items-center gap-1.5 rounded-md border border-lattice-border px-3 py-1.5 text-xs text-lattice-muted transition-colors hover:text-white disabled:opacity-50"
        >
          <Key className="h-3 w-3" />
          Demo Keypair
        </button>
        {wallet.error && (
          <span className="text-xs text-lattice-danger">{wallet.error}</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1.5 rounded-full bg-lattice-panel px-3 py-1 text-xs text-lattice-muted">
        <Wallet className="h-3 w-3" />
        <span className="font-mono">
          {wallet.publicKey ? `${wallet.publicKey.slice(0, 6)}...${wallet.publicKey.slice(-4)}` : ""}
        </span>
        <span className="text-lattice-muted/60">
          ({wallet.source === "freighter" ? "Freighter" : "Demo"})
        </span>
      </div>

      {wallet.balance && (
        <span className="text-xs text-lattice-success">
          {parseFloat(wallet.balance).toFixed(2)} XLM
        </span>
      )}

      <button
        onClick={wallet.fundWithFriendbot}
        className="flex items-center gap-1 rounded-md border border-lattice-border px-2 py-1 text-xs text-lattice-muted transition-colors hover:text-white"
        title="Fund via Friendbot"
      >
        <Droplets className="h-3 w-3" />
        Faucet
      </button>

      <button
        onClick={() => setShowMlDsa(!showMlDsa)}
        className="flex items-center gap-1 rounded-md border border-lattice-border px-2 py-1 text-xs text-lattice-muted transition-colors hover:text-white"
      >
        <Key className="h-3 w-3" />
        ML-DSA
        {wallet.mldsaKeypairs.length > 0 && (
          <span className="rounded-full bg-lattice-accent px-1 text-white">
            {wallet.mldsaKeypairs.length}
          </span>
        )}
        <ChevronDown className={`h-3 w-3 transition-transform ${showMlDsa ? "rotate-180" : ""}`} />
      </button>

      <button
        onClick={wallet.disconnect}
        className="text-lattice-muted transition-colors hover:text-lattice-danger"
        title="Disconnect"
      >
        <LogOut className="h-3.5 w-3.5" />
      </button>

      {wallet.error && (
        <span className="text-xs text-lattice-danger">{wallet.error}</span>
      )}

      {showMlDsa && (
        <div className="absolute right-4 top-14 z-50">
          <MlDsaKeyManager onClose={() => setShowMlDsa(false)} />
        </div>
      )}
    </div>
  );
}
