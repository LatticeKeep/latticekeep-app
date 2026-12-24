import { Shield, Activity, Clock, AlertTriangle } from "lucide-react";

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="rounded-lg border border-lattice-border bg-lattice-panel p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-lattice-muted">{label}</p>
        <Icon className="h-4 w-4 text-lattice-muted" />
      </div>
      <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Dashboard</h1>
        <p className="text-sm text-lattice-muted">
          Post-quantum smart account overview
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Registered Vaults" value="0" icon={Shield} />
        <StatCard label="Active Proposals" value="0" icon={Activity} />
        <StatCard label="Pending Signatures" value="0" icon={Clock} />
        <StatCard label="Alerts" value="0" icon={AlertTriangle} />
      </div>

      <div className="rounded-lg border border-lattice-border bg-lattice-panel p-6">
        <h2 className="text-lg font-medium text-white">Getting Started</h2>
        <p className="mt-2 text-sm text-lattice-muted">
          Register an existing vault or deploy a new one to begin managing your
          post-quantum smart account. All operations are testnet-only.
        </p>
      </div>
    </div>
  );
}
