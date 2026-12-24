"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import type { MlDsaKeypair, MlDsaLevel, Ed25519WalletAdapter } from "@latticekeep/sdk";
import {
  FreighterWalletAdapter,
  KeypairWalletAdapter,
  generateEd25519Keypair,
  generateMlDsaKeypair,
  fundTestnetAccount,
} from "@latticekeep/sdk";
import { isTestnet } from "@/lib/config";

export type WalletSource = "freighter" | "demo-keypair" | "none";

interface WalletState {
  source: WalletSource;
  adapter: Ed25519WalletAdapter | null;
  publicKey: string | null;
  balance: string | null;
  connecting: boolean;
  error: string | null;
  mldsaKeypairs: MlDsaKeypair[];
  activeMldsaIndex: number;
}

interface WalletContextValue extends WalletState {
  connectFreighter: () => Promise<void>;
  generateDemoKeypair: () => Promise<void>;
  disconnect: () => void;
  fundWithFriendbot: () => Promise<void>;
  addMlDsaKeypair: (level: MlDsaLevel) => MlDsaKeypair;
  removeMlDsaKeypair: (index: number) => void;
  setActiveMlDsa: (index: number) => void;
  importMlDsaKeypair: (keypair: MlDsaKeypair) => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used within WalletProvider");
  return ctx;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WalletState>({
    source: "none",
    adapter: null,
    publicKey: null,
    balance: null,
    connecting: false,
    error: null,
    mldsaKeypairs: [],
    activeMldsaIndex: -1,
  });

  const connectFreighter = useCallback(async () => {
    if (!isTestnet()) {
      setState((prev) => ({
        ...prev,
        error: "Freighter connection is restricted to Testnet. Switch your Freighter wallet to Testnet.",
      }));
      return;
    }
    setState((prev) => ({ ...prev, connecting: true, error: null }));
    try {
      const adapter = new FreighterWalletAdapter({ allowMainnet: false });
      const publicKey = await adapter.getPublicKey();
      setState((prev) => ({
        ...prev,
        source: "freighter",
        adapter,
        publicKey,
        connecting: false,
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        connecting: false,
        error: err instanceof Error ? err.message : "Failed to connect Freighter",
      }));
    }
  }, []);

  const generateDemoKeypair = useCallback(async () => {
    setState((prev) => ({ ...prev, connecting: true, error: null }));
    try {
      const kp = generateEd25519Keypair();
      const adapter = KeypairWalletAdapter.fromSecret(kp.secret());
      const publicKey = kp.publicKey();
      setState((prev) => ({
        ...prev,
        source: "demo-keypair",
        adapter,
        publicKey,
        connecting: false,
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        connecting: false,
        error: err instanceof Error ? err.message : "Failed to generate demo keypair",
      }));
    }
  }, []);

  const disconnect = useCallback(() => {
    setState({
      source: "none",
      adapter: null,
      publicKey: null,
      balance: null,
      connecting: false,
      error: null,
      mldsaKeypairs: [],
      activeMldsaIndex: -1,
    });
  }, []);

  const fundWithFriendbot = useCallback(async () => {
    if (!state.publicKey) return;
    setState((prev) => ({ ...prev, error: null }));
    try {
      const result = await fundTestnetAccount(state.publicKey);
      if (!result.success) {
        setState((prev) => ({ ...prev, error: "Friendbot funding failed" }));
        return;
      }
      setState((prev) => ({ ...prev, balance: "10000.0000000" }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : "Friendbot request failed",
      }));
    }
  }, [state.publicKey]);

  const addMlDsaKeypair = useCallback((level: MlDsaLevel): MlDsaKeypair => {
    const kp = generateMlDsaKeypair(level);
    setState((prev) => ({
      ...prev,
      mldsaKeypairs: [...prev.mldsaKeypairs, kp],
      activeMldsaIndex: prev.mldsaKeypairs.length,
    }));
    return kp;
  }, []);

  const removeMlDsaKeypair = useCallback((index: number) => {
    setState((prev) => {
      const updated = prev.mldsaKeypairs.filter((_, i) => i !== index);
      let newActive = prev.activeMldsaIndex;
      if (index === prev.activeMldsaIndex) {
        newActive = updated.length > 0 ? 0 : -1;
      } else if (index < prev.activeMldsaIndex) {
        newActive = prev.activeMldsaIndex - 1;
      }
      return { ...prev, mldsaKeypairs: updated, activeMldsaIndex: newActive };
    });
  }, []);

  const setActiveMlDsa = useCallback((index: number) => {
    setState((prev) => ({ ...prev, activeMldsaIndex: index }));
  }, []);

  const importMlDsaKeypair = useCallback((keypair: MlDsaKeypair) => {
    setState((prev) => ({
      ...prev,
      mldsaKeypairs: [...prev.mldsaKeypairs, keypair],
      activeMldsaIndex: prev.mldsaKeypairs.length,
    }));
  }, []);

  const value: WalletContextValue = {
    ...state,
    connectFreighter,
    generateDemoKeypair,
    disconnect,
    fundWithFriendbot,
    addMlDsaKeypair,
    removeMlDsaKeypair,
    setActiveMlDsa,
    importMlDsaKeypair,
  };

  return (
    <WalletContext.Provider value={value}>
      {children}
    </WalletContext.Provider>
  );
}
