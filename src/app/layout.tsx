import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LatticeKeep — Hybrid Post-Quantum Treasury",
  description:
    "Post-quantum multisig vault dashboard for Stellar Protocol 30. TESTNET ONLY — Unaudited v0.1.0.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
