import Link from "next/link";
import { Shield } from "lucide-react";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-lattice-dark p-8">
      <Shield className="h-12 w-12 text-lattice-muted" />
      <h1 className="mt-4 text-2xl font-semibold text-white">404</h1>
      <p className="mt-2 text-sm text-lattice-muted">Page not found</p>
      <Link
        href="/dashboard"
        className="mt-6 rounded-md bg-lattice-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-lattice-accent/80"
      >
        Go to Dashboard
      </Link>
    </main>
  );
}
