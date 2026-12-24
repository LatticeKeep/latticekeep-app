import { RegisterVaultForm } from "@/components/register-vault-form";

export default function RegisterPage() {
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">
          Register Existing Vault
        </h1>
        <p className="text-sm text-lattice-muted">
          Import a previously deployed hybrid vault by its contract ID
        </p>
      </div>

      <div className="rounded-lg border border-lattice-border bg-lattice-panel p-5">
        <RegisterVaultForm />
      </div>
    </div>
  );
}
