"use client";

import { AlertTriangle } from "lucide-react";

export function TestnetBanner() {
  return (
    <div className="flex items-center justify-center gap-2 bg-lattice-warning/10 px-4 py-1.5 text-xs font-medium text-lattice-warning">
      <AlertTriangle className="h-3 w-3" />
      <span>TESTNET ONLY | UNAUDITED v0.1.0 | NO REAL FUNDS</span>
    </div>
  );
}
