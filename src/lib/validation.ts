import { z } from "zod";

const stellarAddressRegex = /^[GC][A-Z2-7]{55}$/;

export const stellarAddressSchema = z
  .string()
  .regex(stellarAddressRegex, "Invalid Stellar address");

export const contractIdSchema = z
  .string()
  .regex(/^C[A-Z2-7]{55}$/, "Invalid contract ID (must start with C)");

export const hexBytes32Schema = z
  .string()
  .regex(/^[a-f0-9]{64}$/, "Must be 64 hex characters (32 bytes)");

export const signerKindSchema = z.number().int().min(0).max(3);

export const createVaultSchema = z.object({
  label: z.string().min(1).max(100),
  verifierId: contractIdSchema,
  network: z.literal("testnet"),
});

export const registerVaultSchema = z.object({
  contractId: contractIdSchema,
  label: z.string().min(1).max(100).optional(),
});

export const createProposalSchema = z.object({
  kind: z.enum(["transfer", "governance", "recovery"]),
  title: z.string().min(1).max(200),
  payloadJson: z.record(z.unknown()),
  authEntryXdr: z.string().min(1),
  payloadHashHex: hexBytes32Schema,
  nonce: z.string().min(1),
  expirationLedger: z.number().int().positive(),
});

export const addSignatureSchema = z.object({
  signerIdHex: hexBytes32Schema,
  signerKind: signerKindSchema,
  sigDataBase64: z.string().min(1),
  signedVia: z.enum(["freighter", "local-demo", "browser-mldsa", "offline-cli"]),
});

export function validateContractId(id: string): boolean {
  return contractIdSchema.safeParse(id).success;
}

export function validateHexBytes32(hex: string): boolean {
  return hexBytes32Schema.safeParse(hex).success;
}
