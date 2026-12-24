import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        lattice: {
          dark: "#0a0e1a",
          panel: "#111827",
          border: "#1e293b",
          accent: "#6366f1",
          success: "#22c55e",
          warning: "#f59e0b",
          danger: "#ef4444",
          muted: "#64748b",
        },
      },
    },
  },
  plugins: [],
};

export default config;
