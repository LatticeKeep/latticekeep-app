"use client";

import { Lock } from "lucide-react";

export function ProposalComposer({ vaultId: _vaultId }: { vaultId: string }) {
  return (
    <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4">
      <h3 className="text-sm font-medium text-white">New Proposal</h3>
      <div className="mt-3 rounded-md border border-lattice-warning/30 bg-lattice-warning/5 p-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-lattice-warning" />
          <p className="text-sm font-medium text-lattice-warning">
            Proposal creation is unavailable
          </p>
        </div>
        <p className="mt-2 text-xs text-lattice-muted">
          This operation requires an authentication system that has not yet been
          implemented. Proposal creation will be enabled once caller identity can
          be verified.
        </p>
      </div>
    </div>
  );
}
