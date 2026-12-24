"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Shield,
  LayoutDashboard,
  Plus,
  Settings,
  Activity,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/vaults", label: "Vaults", icon: Shield },
  { href: "/dashboard/deploy", label: "Deploy", icon: Plus },
  { href: "/dashboard/activity", label: "Activity", icon: Activity },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex h-screen w-56 flex-col border-r border-lattice-border bg-lattice-dark">
      <div className="flex items-center gap-2 px-4 py-5">
        <Shield className="h-6 w-6 text-lattice-accent" />
        <span className="text-lg font-semibold text-white">LatticeKeep</span>
      </div>

      <nav className="flex-1 space-y-1 px-2">
        {NAV_ITEMS.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                isActive
                  ? "bg-lattice-accent/10 text-lattice-accent"
                  : "text-lattice-muted hover:bg-lattice-panel hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-lattice-border px-4 py-3">
        <p className="text-xs text-lattice-muted">Testnet Only</p>
        <div className="mt-1 flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-lattice-success" />
          <span className="text-xs text-lattice-muted">Soroban RPC</span>
        </div>
      </div>
    </aside>
  );
}
