"use client";

import { Network } from "lucide-react";

export function TopBar() {
  return (
    <header className="flex h-14 items-center justify-between border-b border-lattice-border bg-lattice-dark px-6">
      <div />
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 rounded-full bg-lattice-panel px-3 py-1 text-xs text-lattice-muted">
          <Network className="h-3 w-3" />
          Stellar Testnet
        </div>
      </div>
    </header>
  );
}
