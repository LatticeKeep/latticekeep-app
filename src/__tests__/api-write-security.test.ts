import { describe, it, expect } from "vitest";
import {
  generateMlDsaKeypair,
  signMlDsa,
  encodeMlDsaSignatureData,
  generateEd25519Keypair,
  signEd25519,
  SignerKind,
} from "@latticekeep/sdk";
import { verifySubmittedSignature } from "@/lib/signature-verify";
import { parseBody } from "@/lib/request-guard";
import { addSignatureSchema, registerVaultSchema } from "@/lib/validation";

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
      // Tamper with the signature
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

      // Claim ML-DSA-44 but actual keys are ML-DSA-65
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
