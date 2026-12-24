import Link from "next/link";
import { Shield, ArrowRight, Lock, Cpu } from "lucide-react";
import { VaultFlowVisualizer } from "@/components/visualizer/VaultFlowVisualizer";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-lattice-dark p-8">
      <div className="mx-auto max-w-xl text-center">
        <div className="mb-6 flex justify-center">
          <Shield className="h-16 w-16 text-lattice-accent" />
        </div>
        <h1 className="text-4xl font-bold tracking-tight text-white">
          LatticeKeep
        </h1>
        <p className="mt-4 text-lg text-lattice-muted">
          Hybrid Post-Quantum Treasury Dashboard
        </p>
        <p className="mt-2 text-sm text-lattice-muted">
          Stellar Protocol 30 &middot; Soroban Smart Accounts
        </p>

        <Link
          href="/dashboard"
          className="mt-8 inline-flex items-center gap-2 rounded-md bg-lattice-accent px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-lattice-accent/80"
        >
          Open Dashboard
          <ArrowRight className="h-4 w-4" />
        </Link>

        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4 text-left">
            <Lock className="mb-2 h-5 w-5 text-lattice-accent" />
            <h3 className="text-sm font-medium text-white">
              Post-Quantum Security
            </h3>
            <p className="mt-1 text-xs text-lattice-muted">
              ML-DSA + Ed25519 hybrid authentication protects against quantum
              threats.
            </p>
          </div>
          <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4 text-left">
            <Cpu className="mb-2 h-5 w-5 text-lattice-accent" />
            <h3 className="text-sm font-medium text-white">
              Custom Smart Accounts
            </h3>
            <p className="mt-1 text-xs text-lattice-muted">
              CAP-87 Soroban contracts with multi-sig, timelocks, and spending
              policies.
            </p>
          </div>
        </div>

        <p className="mt-8 text-xs text-lattice-muted/60">
          Testnet Only &middot; No Real Funds &middot; Experimental Software
        </p>
      </div>

      <div className="mx-auto mt-12 w-full max-w-6xl">
        <VaultFlowVisualizer defaultMode="explorer" />
      </div>
    </main>
  );
}
