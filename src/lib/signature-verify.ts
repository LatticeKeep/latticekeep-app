import {
  verifyEd25519,
  verifyMlDsa,
  decodeMlDsaSignatureData,
  computeMlDsaKeyHash,
  inferMlDsaLevel,
  SignerKind,
  ED25519_SIG_LENGTH,
} from "@latticekeep/sdk";
import type { MlDsaLevel } from "@latticekeep/sdk";
import { MLDSA_CONTEXT } from "./config";

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const SIGNER_KIND_TO_MLDSA_LEVEL: Record<number, MlDsaLevel> = {
  [SignerKind.MlDsa44]: "ML-DSA-44",
  [SignerKind.MlDsa65]: "ML-DSA-65",
  [SignerKind.MlDsa87]: "ML-DSA-87",
};

export interface VerifySignatureParams {
  signerIdHex: string;
  signerKind: number;
  sigDataBase64: string;
  payloadHashHex: string;
}

export interface VerifySignatureResult {
  valid: boolean;
  error?: string;
}

export function verifySubmittedSignature(
  params: VerifySignatureParams,
): VerifySignatureResult {
  const { signerIdHex, signerKind, sigDataBase64, payloadHashHex } = params;
  const payloadHash = fromHex(payloadHashHex);

  if (payloadHash.length !== 32) {
    return { valid: false, error: "Invalid payload hash length" };
  }

  let sigBytes: Uint8Array;
  try {
    sigBytes = Uint8Array.from(Buffer.from(sigDataBase64, "base64"));
  } catch {
    return { valid: false, error: "Invalid base64 signature data" };
  }

  if (sigBytes.length === 0) {
    return { valid: false, error: "Empty signature data" };
  }

  if (signerKind === SignerKind.Ed25519) {
    return verifyEd25519Signature(signerIdHex, payloadHash, sigBytes);
  }

  const mldsaLevel = SIGNER_KIND_TO_MLDSA_LEVEL[signerKind];
  if (mldsaLevel) {
    return verifyMlDsaSignature(signerIdHex, payloadHash, sigBytes, mldsaLevel);
  }

  return { valid: false, error: `Unknown signer kind: ${signerKind}` };
}

function verifyEd25519Signature(
  signerIdHex: string,
  payloadHash: Uint8Array,
  sigBytes: Uint8Array,
): VerifySignatureResult {
  if (sigBytes.length !== ED25519_SIG_LENGTH) {
    return {
      valid: false,
      error: `Ed25519 signature must be ${ED25519_SIG_LENGTH} bytes, got ${sigBytes.length}`,
    };
  }

  const pubKeyBytes = fromHex(signerIdHex);
  const ok = verifyEd25519(pubKeyBytes, payloadHash, sigBytes);
  if (!ok) {
    return { valid: false, error: "Ed25519 signature verification failed" };
  }
  return { valid: true };
}

function verifyMlDsaSignature(
  signerIdHex: string,
  payloadHash: Uint8Array,
  sigBytes: Uint8Array,
  expectedLevel: MlDsaLevel,
): VerifySignatureResult {
  let decoded;
  try {
    decoded = decodeMlDsaSignatureData(sigBytes);
  } catch {
    return { valid: false, error: "Failed to decode ML-DSA signature data XDR" };
  }

  const keyHash = computeMlDsaKeyHash(decoded.publicKey);
  if (toHex(keyHash) !== signerIdHex) {
    return {
      valid: false,
      error: "ML-DSA public key hash does not match signer ID",
    };
  }

  let inferredLevel: MlDsaLevel;
  try {
    inferredLevel = inferMlDsaLevel(decoded.publicKey.length, decoded.signature.length);
  } catch {
    return { valid: false, error: "Cannot infer ML-DSA level from key/signature lengths" };
  }

  if (inferredLevel !== expectedLevel) {
    return {
      valid: false,
      error: `ML-DSA level mismatch: expected ${expectedLevel}, got ${inferredLevel}`,
    };
  }

  const ok = verifyMlDsa(
    expectedLevel,
    decoded.publicKey,
    payloadHash,
    decoded.signature,
    { context: MLDSA_CONTEXT },
  );

  if (!ok) {
    return { valid: false, error: "ML-DSA signature verification failed" };
  }
  return { valid: true };
}
