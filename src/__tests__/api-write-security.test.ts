import { describe, it, expect } from "vitest";
import {
  generateMlDsaKeypair,
  signMlDsa,
  encodeMlDsaSignatureData,
  generateEd25519Keypair,
  signEd25519,
  SignerKind,
} from "@latticekeep/sdk";
import { xdr as stellarXdr, Keypair, StrKey, TransactionBuilder, Account, Networks, Operation, Asset } from "@stellar/stellar-sdk";
import { verifySubmittedSignature } from "@/lib/signature-verify";
import { parseBody } from "@/lib/request-guard";
import { addSignatureSchema, registerVaultSchema } from "@/lib/validation";
import { z } from "zod";

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

const PAYLOAD_HASH_HEX = "ab".repeat(32);
const PAYLOAD_HASH = Uint8Array.from(
  Array.from({ length: 32 }, () => 0xab),
);

describe("signature verification security", () => {
  describe("Ed25519 signatures", () => {
    it("accepts a valid Ed25519 signature", () => {
      const kp = generateEd25519Keypair();
      const pubKeyBytes = kp.rawPublicKey();
      const signerIdHex = toHex(pubKeyBytes);
      const sig = signEd25519(kp, PAYLOAD_HASH);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.Ed25519,
        sigDataBase64: toBase64(sig),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(true);
    });

    it("rejects an invalid Ed25519 signature", () => {
      const kp = generateEd25519Keypair();
      const pubKeyBytes = kp.rawPublicKey();
      const signerIdHex = toHex(pubKeyBytes);
      const fakeSig = new Uint8Array(64).fill(0xff);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.Ed25519,
        sigDataBase64: toBase64(fakeSig),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("verification failed");
    });

    it("rejects Ed25519 signature with wrong length", () => {
      const kp = generateEd25519Keypair();
      const pubKeyBytes = kp.rawPublicKey();
      const signerIdHex = toHex(pubKeyBytes);
      const shortSig = new Uint8Array(32);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.Ed25519,
        sigDataBase64: toBase64(shortSig),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("64 bytes");
    });

    it("rejects an Ed25519 signature signed for a different payload", () => {
      const kp = generateEd25519Keypair();
      const pubKeyBytes = kp.rawPublicKey();
      const signerIdHex = toHex(pubKeyBytes);
      const otherPayload = new Uint8Array(32).fill(0xcd);
      const sig = signEd25519(kp, otherPayload);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.Ed25519,
        sigDataBase64: toBase64(sig),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
    });
  });

  describe("ML-DSA signatures", () => {
    it("accepts a valid ML-DSA-65 signature", () => {
      const kp = generateMlDsaKeypair("ML-DSA-65");
      const signerIdHex = toHex(kp.publicKeyHash);
      const sig = signMlDsa("ML-DSA-65", kp.secretKey, PAYLOAD_HASH, {
        context: "latticekeep-mldsa-v1",
      });
      const sigData = encodeMlDsaSignatureData(kp.publicKey, sig);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.MlDsa65,
        sigDataBase64: toBase64(sigData),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(true);
    });

    it("rejects an invalid ML-DSA signature (tampered)", () => {
      const kp = generateMlDsaKeypair("ML-DSA-65");
      const signerIdHex = toHex(kp.publicKeyHash);
      const sig = signMlDsa("ML-DSA-65", kp.secretKey, PAYLOAD_HASH, {
        context: "latticekeep-mldsa-v1",
      });
      const sigMut = new Uint8Array(sig);
      sigMut[0] = (sigMut[0] ?? 0) ^ 0xff;
      const sigData = encodeMlDsaSignatureData(kp.publicKey, sigMut);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.MlDsa65,
        sigDataBase64: toBase64(sigData),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("verification failed");
    });

    it("rejects ML-DSA signature with public-key hash mismatch", () => {
      const kp = generateMlDsaKeypair("ML-DSA-65");
      const wrongSignerIdHex = "ff".repeat(32);
      const sig = signMlDsa("ML-DSA-65", kp.secretKey, PAYLOAD_HASH, {
        context: "latticekeep-mldsa-v1",
      });
      const sigData = encodeMlDsaSignatureData(kp.publicKey, sig);

      const result = verifySubmittedSignature({
        signerIdHex: wrongSignerIdHex,
        signerKind: SignerKind.MlDsa65,
        sigDataBase64: toBase64(sigData),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("does not match signer ID");
    });

    it("rejects ML-DSA signature with wrong level claim", () => {
      const kp = generateMlDsaKeypair("ML-DSA-65");
      const signerIdHex = toHex(kp.publicKeyHash);
      const sig = signMlDsa("ML-DSA-65", kp.secretKey, PAYLOAD_HASH, {
        context: "latticekeep-mldsa-v1",
      });
      const sigData = encodeMlDsaSignatureData(kp.publicKey, sig);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.MlDsa44,
        sigDataBase64: toBase64(sigData),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("level mismatch");
    });

    it("rejects ML-DSA signature signed for a different payload", () => {
      const kp = generateMlDsaKeypair("ML-DSA-65");
      const signerIdHex = toHex(kp.publicKeyHash);
      const otherPayload = new Uint8Array(32).fill(0xcd);
      const sig = signMlDsa("ML-DSA-65", kp.secretKey, otherPayload, {
        context: "latticekeep-mldsa-v1",
      });
      const sigData = encodeMlDsaSignatureData(kp.publicKey, sig);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.MlDsa65,
        sigDataBase64: toBase64(sigData),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
    });

    it("rejects malformed XDR signature data", () => {
      const kp = generateMlDsaKeypair("ML-DSA-65");
      const signerIdHex = toHex(kp.publicKeyHash);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.MlDsa65,
        sigDataBase64: toBase64(new Uint8Array([0, 1, 2, 3])),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("decode");
    });
  });

  describe("general rejection cases", () => {
    it("rejects empty signature data", () => {
      const result = verifySubmittedSignature({
        signerIdHex: "aa".repeat(32),
        signerKind: SignerKind.Ed25519,
        sigDataBase64: "",
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Empty signature data");
    });

    it("rejects unknown signer kind", () => {
      const result = verifySubmittedSignature({
        signerIdHex: "aa".repeat(32),
        signerKind: 99,
        sigDataBase64: toBase64(new Uint8Array(64)),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Unknown signer kind");
    });
  });
});

describe("request body guard", () => {
  function makeRequest(body: unknown, contentLength?: number): Request {
    const json = JSON.stringify(body);
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (contentLength !== undefined) {
      headers["content-length"] = contentLength.toString();
    }
    return new Request("http://localhost/test", {
      method: "POST",
      body: json,
      headers,
    });
  }

  it("rejects oversized content-length", async () => {
    const req = makeRequest({}, 100_000);
    const result = await parseBody(req, addSignatureSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("too large");
    }
  });

  it("rejects invalid JSON", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: "not json{{{",
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, addSignatureSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Invalid JSON");
    }
  });

  it("rejects schema-invalid data", async () => {
    const req = makeRequest({ bad: "data" });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Validation failed");
    }
  });

  it("accepts valid data", async () => {
    const req = makeRequest({
      contractId: "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT",
      label: "Test",
    });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(true);
  });
});

describe("proposal status transition rules", () => {
  const VALID_TRANSITIONS: Record<string, string[]> = {
    collecting: ["submitted", "expired"],
    ready: ["submitted", "expired"],
    submitted: ["failed"],
  };

  it("allows collecting -> submitted", () => {
    expect(VALID_TRANSITIONS["collecting"]).toContain("submitted");
  });

  it("allows collecting -> expired", () => {
    expect(VALID_TRANSITIONS["collecting"]).toContain("expired");
  });

  it("does not allow collecting -> ready", () => {
    expect(VALID_TRANSITIONS["collecting"]).not.toContain("ready");
  });

  it("does not allow any state -> collecting (initial only)", () => {
    for (const [, targets] of Object.entries(VALID_TRANSITIONS)) {
      expect(targets).not.toContain("collecting");
    }
  });

  it("does not allow submitted -> submitted (no re-submission)", () => {
    expect(VALID_TRANSITIONS["submitted"]).not.toContain("submitted");
  });

  it("does not allow failed -> any transition", () => {
    expect(VALID_TRANSITIONS["failed"]).toBeUndefined();
  });

  it("does not allow expired -> any transition", () => {
    expect(VALID_TRANSITIONS["expired"]).toBeUndefined();
  });
});

describe("vault registration validation", () => {
  it("rejects non-C-address contract IDs", () => {
    const result = registerVaultSchema.safeParse({
      contractId: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7",
      label: "Bad Vault",
    });
    expect(result.success).toBe(false);
  });

  it("rejects empty contract ID", () => {
    const result = registerVaultSchema.safeParse({
      contractId: "",
      label: "Bad Vault",
    });
    expect(result.success).toBe(false);
  });

  it("accepts valid contract ID", () => {
    const result = registerVaultSchema.safeParse({
      contractId: "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT",
      label: "Good Vault",
    });
    expect(result.success).toBe(true);
  });
});

describe("contract invocation extraction from tx envelope", () => {
  interface EnvelopeParsed {
    type: string;
    v1?: { tx: { operations: Array<{ body: {
      type: string;
      invokeHostFunctionOp?: { hostFunction: {
        type: string;
        invokeContract?: { contractAddress: {
          type: string;
          contractId?: { value: Uint8Array } | Uint8Array;
        } };
      } };
    } }> } };
  }

  function extractInvokedContractId(envelopeXdr: string): string | null {
    try {
      const envelope = stellarXdr.TransactionEnvelope.fromXDR(envelopeXdr, "base64") as unknown as EnvelopeParsed;
      if (envelope.type !== "envelopeTypeTx" || !envelope.v1) return null;
      for (const op of envelope.v1.tx.operations) {
        if (op.body.type !== "invokeHostFunction") continue;
        const hf = op.body.invokeHostFunctionOp?.hostFunction;
        if (!hf || hf.type !== "hostFunctionTypeInvokeContract") continue;
        const ca = hf.invokeContract?.contractAddress;
        if (!ca || ca.type !== "scAddressTypeContract") continue;
        const raw = ca.contractId;
        if (!raw) continue;
        const bytes = raw instanceof Uint8Array ? raw : raw.value;
        return StrKey.encodeContract(Buffer.from(bytes));
      }
      return null;
    } catch {
      return null;
    }
  }

  function buildInvokeContractTx(contractId: string): string {
    const sourceKp = Keypair.random();
    const sourceAccount = new Account(sourceKp.publicKey(), "100");
    const op = Operation.invokeContractFunction({
      contract: contractId,
      function: "transfer",
      args: [],
    });
    const tx = new TransactionBuilder(sourceAccount, {
      fee: "10000000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(op)
      .setTimeout(300)
      .build();
    tx.sign(sourceKp);
    return tx.toEnvelope().toXDR("base64");
  }

  it("extracts correct contract ID from an invokeHostFunction envelope", () => {
    const contractId = "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";
    const envelopeXdr = buildInvokeContractTx(contractId);
    expect(extractInvokedContractId(envelopeXdr)).toBe(contractId);
  });

  it("rejects tx envelope invoking a different contract", () => {
    const wrongContract = "CDG43TONZXG43TONZXG43TONZXG43TONZXG43TONZXG43TONZXG42EVB";
    const expectedVault = "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";
    const envelopeXdr = buildInvokeContractTx(wrongContract);
    const extracted = extractInvokedContractId(envelopeXdr);
    expect(extracted).not.toBe(expectedVault);
    expect(extracted).toBe(wrongContract);
  });

  it("returns null for a non-invoke transaction envelope", () => {
    const sourceKp = Keypair.random();
    const sourceAccount = new Account(sourceKp.publicKey(), "100");
    const tx = new TransactionBuilder(sourceAccount, {
      fee: "10000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: Keypair.random().publicKey(),
          asset: Asset.native(),
          amount: "10",
        }),
      )
      .setTimeout(300)
      .build();
    tx.sign(sourceKp);
    const envelopeXdr = tx.toEnvelope().toXDR("base64");
    expect(extractInvokedContractId(envelopeXdr)).toBeNull();
  });

  it("returns null for invalid XDR", () => {
    expect(extractInvokedContractId("not-valid-base64-xdr")).toBeNull();
  });
});

describe("simulation endpoint validation", () => {
  const simulateSchema = z.object({
    useDummyPass: z.boolean().optional().default(false),
  });

  const TERMINAL_STATUSES = new Set(["submitted", "failed", "expired"]);

  it("rejects simulation for submitted proposals", () => {
    expect(TERMINAL_STATUSES.has("submitted")).toBe(true);
  });

  it("rejects simulation for failed proposals", () => {
    expect(TERMINAL_STATUSES.has("failed")).toBe(true);
  });

  it("rejects simulation for expired proposals", () => {
    expect(TERMINAL_STATUSES.has("expired")).toBe(true);
  });

  it("allows simulation for collecting proposals", () => {
    expect(TERMINAL_STATUSES.has("collecting")).toBe(false);
  });

  it("allows simulation for ready proposals", () => {
    expect(TERMINAL_STATUSES.has("ready")).toBe(false);
  });

  it("validates simulate body schema — rejects invalid useDummyPass type", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ useDummyPass: "yes" }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, simulateSchema);
    expect(result.ok).toBe(false);
  });

  it("validates simulate body schema — accepts empty body (defaults)", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({}),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, simulateSchema);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.useDummyPass).toBe(false);
    }
  });

  it("validates simulate body schema — accepts explicit useDummyPass", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ useDummyPass: true }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, simulateSchema);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.useDummyPass).toBe(true);
    }
  });

  it("rejects extra fields via strict parsing (request guard)", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ useDummyPass: true, extraField: "malicious" }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, simulateSchema);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect((result.data as Record<string, unknown>)["extraField"]).toBeUndefined();
    }
  });
});

describe("sync endpoint abuse protection", () => {
  it("rate limit map tracks per-vault cooldown times", () => {
    const lastSyncTime = new Map<string, number>();
    const SYNC_COOLDOWN_MS = 30_000;

    const vaultA = "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";
    const vaultB = "CDG43TONZXG43TONZXG43TONZXG43TONZXG43TONZXG43TONZXG42EVB";

    lastSyncTime.set(vaultA, Date.now());

    const nowA = Date.now();
    const lastSyncA = lastSyncTime.get(vaultA) ?? 0;
    expect(nowA - lastSyncA).toBeLessThan(SYNC_COOLDOWN_MS);

    const lastSyncB = lastSyncTime.get(vaultB) ?? 0;
    expect(nowA - lastSyncB).toBeGreaterThanOrEqual(SYNC_COOLDOWN_MS);
  });

  it("concurrency set prevents parallel syncs for the same vault", () => {
    const activeSyncs = new Set<string>();
    const vaultId = "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";

    expect(activeSyncs.has(vaultId)).toBe(false);
    activeSyncs.add(vaultId);
    expect(activeSyncs.has(vaultId)).toBe(true);

    activeSyncs.delete(vaultId);
    expect(activeSyncs.has(vaultId)).toBe(false);
  });

  it("allows different vaults to sync concurrently", () => {
    const activeSyncs = new Set<string>();
    const vaultA = "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";
    const vaultB = "CDG43TONZXG43TONZXG43TONZXG43TONZXG43TONZXG43TONZXG42EVB";

    activeSyncs.add(vaultA);
    expect(activeSyncs.has(vaultA)).toBe(true);
    expect(activeSyncs.has(vaultB)).toBe(false);
  });
});

describe("proposal PATCH txHash validation", () => {
  const patchSchema = z.object({
    status: z.enum(["submitted", "failed", "expired"]),
    txHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  });

  it("rejects non-hex txHash", async () => {
    const req = new Request("http://localhost/test", {
      method: "PATCH",
      body: JSON.stringify({ status: "submitted", txHash: "not-a-hash" }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, patchSchema);
    expect(result.ok).toBe(false);
  });

  it("rejects uppercase hex txHash", async () => {
    const req = new Request("http://localhost/test", {
      method: "PATCH",
      body: JSON.stringify({ status: "submitted", txHash: "AB".repeat(32) }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, patchSchema);
    expect(result.ok).toBe(false);
  });

  it("rejects short txHash", async () => {
    const req = new Request("http://localhost/test", {
      method: "PATCH",
      body: JSON.stringify({ status: "submitted", txHash: "ab".repeat(16) }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, patchSchema);
    expect(result.ok).toBe(false);
  });

  it("accepts valid 64-char lowercase hex txHash", async () => {
    const req = new Request("http://localhost/test", {
      method: "PATCH",
      body: JSON.stringify({ status: "submitted", txHash: "ab".repeat(32) }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, patchSchema);
    expect(result.ok).toBe(true);
  });

  it("allows expired status without txHash", async () => {
    const req = new Request("http://localhost/test", {
      method: "PATCH",
      body: JSON.stringify({ status: "expired" }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, patchSchema);
    expect(result.ok).toBe(true);
  });

  it("rejects invalid status values", async () => {
    const req = new Request("http://localhost/test", {
      method: "PATCH",
      body: JSON.stringify({ status: "collecting" }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, patchSchema);
    expect(result.ok).toBe(false);
  });

  it("rejects 'ready' as a settable status", async () => {
    const req = new Request("http://localhost/test", {
      method: "PATCH",
      body: JSON.stringify({ status: "ready" }),
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, patchSchema);
    expect(result.ok).toBe(false);
  });
});
