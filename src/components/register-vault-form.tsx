"use client";

import { Lock } from "lucide-react";

export function RegisterVaultForm() {
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-lattice-warning/30 bg-lattice-warning/5 p-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-lattice-warning" />
          <p className="text-sm font-medium text-lattice-warning">
            Vault registration is unavailable
          </p>
        </div>
        <p className="mt-2 text-xs text-lattice-muted">
          This operation requires an authentication system that has not yet been
          implemented. Vault registration will be enabled once caller identity
          can be verified.
        </p>
      </div>
    </div>
  );
}
