"use client";

export function TestnetBanner() {
  return (
    <div className="flex items-center justify-center px-4 py-1 text-xs text-lattice-muted">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-lattice-border bg-lattice-panel px-2.5 py-0.5">
        <span className="h-1.5 w-1.5 rounded-full bg-green-400" />
        Stellar Testnet
      </span>
    </div>
  );
}
