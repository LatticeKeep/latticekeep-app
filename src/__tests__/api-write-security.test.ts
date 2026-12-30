import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  generateMlDsaKeypair,
  signMlDsa,
  encodeMlDsaSignatureData,
  generateEd25519Keypair,
  signEd25519,
  SignerKind,
} from "@latticekeep/sdk";
import {
  xdr as stellarXdr,
  Keypair,
  TransactionBuilder,
  Account,
  Networks,
  Operation,
  Asset,
  nativeToScVal,
  Address,
} from "@stellar/stellar-sdk";
import { verifySubmittedSignature } from "@/lib/signature-verify";
import { parseBody } from "@/lib/request-guard";
import { addSignatureSchema, registerVaultSchema } from "@/lib/validation";
import { verifyProposalEnvelope } from "@/lib/tx-verify";

// ─── Shared mock fns (file-scoped) ──────────────────────────────────

const mockGetProposal = vi.fn();
const mockUpdateStatusAtomic = vi.fn();
const mockGetRpcServer = vi.fn();
const mockGetVerifiedRpcServer = vi.fn(
  () => Promise.resolve(mockGetRpcServer()),
);
const mockGetVault = vi.fn();
const mockInsertProposal = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockCountRecent = vi.fn();
const mockListSignatures = vi.fn();
const mockInsertSignature = vi.fn();

const TEST_CONTRACT_ID =
  "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";
const WRONG_CONTRACT_ID =
  "CDG43TONZXG43TONZXG43TONZXG43TONZXG43TONZXG43TONZXG42EVB";

const TEST_DESTINATION = Keypair.random().publicKey();
const TEST_ASSET_CONTRACT_ID = Asset.native().contractId(Networks.TESTNET);
const TEST_AMOUNT_STROOPS = 1000000000n; // 100 XLM

function buildTransferArgs(
  destination: string,
  assetContractId: string,
  amount: bigint,
): stellarXdr.ScVal[] {
  return [
    new Address(destination).toScVal(),
    new Address(assetContractId).toScVal(),
    nativeToScVal(amount, { type: "i128" }),
  ];
}

vi.mock("@/lib/db/queries", () => ({
  getProposal: (...args: unknown[]) => mockGetProposal(...args),
  listProposals: vi.fn().mockResolvedValue([]),
  listSignatures: (...args: unknown[]) => mockListSignatures(...args),
  insertSignature: (...args: unknown[]) => mockInsertSignature(...args),
  updateProposalStatus: vi.fn(),
  updateProposalStatusAtomic: (...args: unknown[]) =>
    mockUpdateStatusAtomic(...args),
  getVault: (...args: unknown[]) => mockGetVault(...args),
  insertProposal: (...args: unknown[]) => mockInsertProposal(...args),
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  countRecentRows: (...args: unknown[]) => mockCountRecent(...args),
  insertVault: vi.fn(),
  listVaults: vi.fn().mockResolvedValue([]),
  updateProposalSimulation: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  isDatabaseConfigured: () => true,
}));

vi.mock("@/lib/stellar", () => ({
  getRpcServer: () => mockGetRpcServer(),
  getVerifiedRpcServer: () => mockGetVerifiedRpcServer(),
  getVaultClient: vi.fn((contractId: string) => ({
    buildTransferOperation: (
      destination: string,
      assetContractId: string,
      amount: bigint,
    ) =>
      Operation.invokeContractFunction({
        contract: contractId,
        function: "transfer",
        args: buildTransferArgs(destination, assetContractId, amount),
      }),
  })),
  getVerifierClient: vi.fn(),
}));

// ─── Helpers ─────────────────────────────────────────────────────────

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

function buildInvokeContractTx(
  contractId: string,
  fnName = "transfer",
  args: stellarXdr.ScVal[] = [],
): string {
  const sourceKp = Keypair.random();
  const sourceAccount = new Account(sourceKp.publicKey(), "100");
  const op = Operation.invokeContractFunction({
    contract: contractId,
    function: fnName,
    args,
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

function buildMultiOpTx(
  contractId: string,
  fnName = "transfer",
  args: stellarXdr.ScVal[] = [],
): string {
  const sourceKp = Keypair.random();
  const sourceAccount = new Account(sourceKp.publicKey(), "100");
  const op = Operation.invokeContractFunction({
    contract: contractId,
    function: fnName,
    args,
  });
  const paymentOp = Operation.payment({
    destination: Keypair.random().publicKey(),
    asset: Asset.native(),
    amount: "10",
  });
  const tx = new TransactionBuilder(sourceAccount, {
    fee: "10000000",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(op)
    .addOperation(paymentOp)
    .setTimeout(300)
    .build();
  tx.sign(sourceKp);
  return tx.toEnvelope().toXDR("base64");
}

function buildRealTransferArgs() {
  return buildTransferArgs(
    TEST_DESTINATION,
    TEST_ASSET_CONTRACT_ID,
    TEST_AMOUNT_STROOPS,
  );
}

// ─── Disabled endpoints (Section 1) ────────────────────────────────

describe("disabled write endpoints", () => {
  it("POST /api/vaults returns 403", async () => {
    const { POST } = await import("@/app/api/vaults/route");
    const res = await POST();
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("disabled");
    expect(json.error).toContain("authentication");
  });

  it("POST /api/vaults does not perform database writes", async () => {
    const { POST } = await import("@/app/api/vaults/route");
    await POST();
    expect(mockGetVault).not.toHaveBeenCalled();
    expect(mockCheckRateLimit).not.toHaveBeenCalled();
  });

  it("POST /api/vaults/[id]/proposals returns 403", async () => {
    const { POST } = await import("@/app/api/vaults/[id]/proposals/route");
    const res = await POST();
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("disabled");
  });

  it("POST /api/vaults/[id]/proposals does not perform database writes", async () => {
    const { POST } = await import("@/app/api/vaults/[id]/proposals/route");
    await POST();
    expect(mockInsertProposal).not.toHaveBeenCalled();
    expect(mockCheckRateLimit).not.toHaveBeenCalled();
  });

  it("POST /api/vaults/[id]/sync returns 403", async () => {
    const { POST } = await import("@/app/api/vaults/[id]/sync/route");
    const res = await POST();
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("disabled");
  });

  it("POST /api/vaults/[id]/sync does not perform RPC calls", async () => {
    const { POST } = await import("@/app/api/vaults/[id]/sync/route");
    await POST();
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });

  it("POST /api/proposals/[proposalId]/simulate returns 403", async () => {
    const { POST } = await import(
      "@/app/api/proposals/[proposalId]/simulate/route"
    );
    const res = await POST();
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("disabled");
  });

  it("POST /api/proposals/[proposalId]/simulate does not perform RPC calls or db writes", async () => {
    const { POST } = await import(
      "@/app/api/proposals/[proposalId]/simulate/route"
    );
    await POST();
    expect(mockGetProposal).not.toHaveBeenCalled();
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });

  it("GET /api/vaults still works (read-only)", async () => {
    const { GET } = await import("@/app/api/vaults/route");
    const res = await GET();
    expect(res.status).toBe(200);
  });

  it("GET /api/vaults/[id]/proposals still works (read-only)", async () => {
    const { GET } = await import("@/app/api/vaults/[id]/proposals/route");
    const request = new Request(
      `http://localhost/api/vaults/${TEST_CONTRACT_ID}/proposals`,
    );
    const res = await GET(request, {
      params: Promise.resolve({ id: TEST_CONTRACT_ID }),
    });
    expect(res.status).toBe(200);
  });
});

// ─── Signature verification ──────────────────────────────────────────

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
      const signerIdHex = toHex(kp.rawPublicKey());
      const fakeSig = new Uint8Array(64).fill(0xff);

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.Ed25519,
        sigDataBase64: toBase64(fakeSig),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
    });

    it("rejects Ed25519 signature with wrong length", () => {
      const kp = generateEd25519Keypair();
      const signerIdHex = toHex(kp.rawPublicKey());

      const result = verifySubmittedSignature({
        signerIdHex,
        signerKind: SignerKind.Ed25519,
        sigDataBase64: toBase64(new Uint8Array(32)),
        payloadHashHex: PAYLOAD_HASH_HEX,
      });
      expect(result.valid).toBe(false);
      expect(result.error).toContain("64 bytes");
    });

    it("rejects an Ed25519 signature signed for a different payload", () => {
      const kp = generateEd25519Keypair();
      const signerIdHex = toHex(kp.rawPublicKey());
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

// ─── Request body guard ──────────────────────────────────────────────

describe("request body guard", () => {
  function makeRequest(
    body: string | unknown,
    opts?: { contentLength?: number; contentType?: string; omitContentType?: boolean },
  ): Request {
    const json = typeof body === "string" ? body : JSON.stringify(body);
    const headers: Record<string, string> = {};
    if (!opts?.omitContentType) {
      headers["content-type"] = opts?.contentType ?? "application/json";
    }
    if (opts?.contentLength !== undefined) {
      headers["content-length"] = opts.contentLength.toString();
    }
    return new Request("http://localhost/test", {
      method: "POST",
      body: json,
      headers,
    });
  }

  it("rejects oversized content-length header", async () => {
    const req = makeRequest({}, { contentLength: 100_000 });
    const result = await parseBody(req, addSignatureSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("too large");
  });

  it("rejects body that exceeds byte limit while streaming", async () => {
    const bigPayload = JSON.stringify({ data: "x".repeat(70_000) });
    const req = makeRequest(bigPayload);
    const result = await parseBody(req, addSignatureSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("too large");
  });

  it("measures UTF-8 bytes not JS string length", async () => {
    const multibyte = "\u{1F600}".repeat(10_000);
    const payload = JSON.stringify({ data: multibyte });
    const byteLen = new TextEncoder().encode(payload).byteLength;
    expect(byteLen).toBeGreaterThan(payload.length);
    if (byteLen > 64 * 1024) {
      const req = makeRequest(payload);
      const result = await parseBody(req, addSignatureSchema);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("too large");
    }
  });

  it("rejects non-JSON content type", async () => {
    const req = makeRequest("{}", { contentType: "text/plain" });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Content-Type");
  });

  it("rejects missing content type", async () => {
    const req = makeRequest(
      JSON.stringify({ contractId: TEST_CONTRACT_ID, label: "Test" }),
      { omitContentType: true },
    );
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Content-Type");
  });

  it("accepts application/json with charset parameter", async () => {
    const req = makeRequest(
      { contractId: TEST_CONTRACT_ID, label: "Test" },
      { contentType: "application/json; charset=utf-8" },
    );
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(true);
  });

  it("rejects invalid JSON", async () => {
    const req = makeRequest("not json{{{");
    const result = await parseBody(req, addSignatureSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Invalid JSON");
  });

  it("rejects invalid UTF-8 input gracefully", async () => {
    const invalidUtf8 = new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]); // {<invalid><invalid>}
    const request = new Request("http://localhost/test", {
      method: "POST",
      body: invalidUtf8,
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(request, registerVaultSchema);
    expect(result.ok).toBe(false);
  });

  it("rejects misleading content-length smaller than actual body", async () => {
    const bigPayload = JSON.stringify({ data: "x".repeat(70_000) });
    const req = makeRequest(bigPayload, { contentLength: 10 });
    const result = await parseBody(req, addSignatureSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("too large");
  });

  it("rejects schema-invalid data", async () => {
    const req = makeRequest({ bad: "data" });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Validation failed");
  });

  it("accepts valid data", async () => {
    const req = makeRequest({
      contractId: TEST_CONTRACT_ID,
      label: "Test",
    });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(true);
  });

  it("handles oversized streamed body with correct UTF-8 multibyte counting", async () => {
    const twoByteChar = "\u00e9"; // é — 2 bytes in UTF-8
    const count = Math.ceil((64 * 1024) / 2) + 100;
    const payload = JSON.stringify({ data: twoByteChar.repeat(count) });
    const byteLen = new TextEncoder().encode(payload).byteLength;
    if (byteLen > 64 * 1024) {
      const req = makeRequest(payload);
      const result = await parseBody(req, addSignatureSchema);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("too large");
    }
  });
});

// ─── Transaction envelope verification ────────────────────────────────

describe("transaction envelope verification", () => {
  it("rejects when envelope XDR is empty", () => {
    const result = verifyProposalEnvelope("", {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("Invalid");
  });

  it("rejects invalid XDR", () => {
    const result = verifyProposalEnvelope("not-valid-base64", {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {},
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("Invalid");
  });

  it("rejects envelope invoking wrong contract", () => {
    const args = buildRealTransferArgs();
    const envelopeXdr = buildInvokeContractTx(WRONG_CONTRACT_ID, "transfer", args);
    const result = verifyProposalEnvelope(envelopeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("invokes contract");
  });

  it("rejects non-invoke transaction (payment)", () => {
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

    const result = verifyProposalEnvelope(envelopeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {},
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("invokeHostFunction");
  });

  it("rejects envelope with additional operations", () => {
    const args = buildRealTransferArgs();
    const envelopeXdr = buildMultiOpTx(TEST_CONTRACT_ID, "transfer", args);
    const result = verifyProposalEnvelope(envelopeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("exactly 1 operation");
  });

  it("accepts matching envelope with correct proposal payload", () => {
    const args = buildRealTransferArgs();
    const envelopeXdr = buildInvokeContractTx(
      TEST_CONTRACT_ID,
      "transfer",
      args,
    );
    const result = verifyProposalEnvelope(envelopeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(true);
  });

  it("rejects envelope with wrong destination", () => {
    const wrongDestination = Keypair.random().publicKey();
    const args = buildTransferArgs(
      wrongDestination,
      TEST_ASSET_CONTRACT_ID,
      TEST_AMOUNT_STROOPS,
    );
    const envelopeXdr = buildInvokeContractTx(
      TEST_CONTRACT_ID,
      "transfer",
      args,
    );
    const result = verifyProposalEnvelope(envelopeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("does not match");
  });

  it("rejects envelope with wrong amount", () => {
    const wrongAmount = 999n;
    const args = buildTransferArgs(
      TEST_DESTINATION,
      TEST_ASSET_CONTRACT_ID,
      wrongAmount,
    );
    const envelopeXdr = buildInvokeContractTx(
      TEST_CONTRACT_ID,
      "transfer",
      args,
    );
    const result = verifyProposalEnvelope(envelopeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("does not match");
  });

  it("rejects envelope with wrong asset", () => {
    const wrongAssetId = "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT";
    const args = buildTransferArgs(
      TEST_DESTINATION,
      wrongAssetId,
      TEST_AMOUNT_STROOPS,
    );
    const envelopeXdr = buildInvokeContractTx(
      TEST_CONTRACT_ID,
      "transfer",
      args,
    );
    const result = verifyProposalEnvelope(envelopeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("does not match");
  });

  it("rejects envelope with wrong function name", () => {
    const args = buildRealTransferArgs();
    const envelopeXdr = buildInvokeContractTx(
      TEST_CONTRACT_ID,
      "wrong_function",
      args,
    );
    const result = verifyProposalEnvelope(envelopeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("does not match");
  });

  it("handles fee-bump envelope correctly (accepts valid inner tx)", () => {
    const args = buildRealTransferArgs();
    const sourceKp = Keypair.random();
    const sourceAccount = new Account(sourceKp.publicKey(), "100");
    const op = Operation.invokeContractFunction({
      contract: TEST_CONTRACT_ID,
      function: "transfer",
      args,
    });
    const innerTx = new TransactionBuilder(sourceAccount, {
      fee: "10000000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(op)
      .setTimeout(300)
      .build();
    innerTx.sign(sourceKp);

    const feeBumpTx = TransactionBuilder.buildFeeBumpTransaction(
      sourceKp,
      "20000000",
      innerTx,
      Networks.TESTNET,
    );
    feeBumpTx.sign(sourceKp);
    const feeBumpXdr = feeBumpTx.toEnvelope().toXDR("base64");

    const result = verifyProposalEnvelope(feeBumpXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(true);
  });

  it("rejects fee-bump envelope with wrong contract", () => {
    const args = buildRealTransferArgs();
    const sourceKp = Keypair.random();
    const sourceAccount = new Account(sourceKp.publicKey(), "100");
    const op = Operation.invokeContractFunction({
      contract: WRONG_CONTRACT_ID,
      function: "transfer",
      args,
    });
    const innerTx = new TransactionBuilder(sourceAccount, {
      fee: "10000000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(op)
      .setTimeout(300)
      .build();
    innerTx.sign(sourceKp);

    const feeBumpTx = TransactionBuilder.buildFeeBumpTransaction(
      sourceKp,
      "20000000",
      innerTx,
      Networks.TESTNET,
    );
    feeBumpTx.sign(sourceKp);
    const feeBumpXdr = feeBumpTx.toEnvelope().toXDR("base64");

    const result = verifyProposalEnvelope(feeBumpXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
    });
    expect(result.valid).toBe(false);
  });

  it("rejects unsupported envelope format (sorobanAuth type)", () => {
    const fakeXdr = Buffer.from(
      "000000050000000000000000",
      "hex",
    ).toString("base64");
    const result = verifyProposalEnvelope(fakeXdr, {
      vaultId: TEST_CONTRACT_ID,
      kind: "transfer",
      payloadJson: {},
    });
    expect(result.valid).toBe(false);
  });
});

// ─── Proposal PATCH route: server-driven status transitions ─────────

describe("proposal PATCH route (mocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mockListSignatures.mockResolvedValue([]);
  });

  async function callPatch(proposalId: string, body: unknown) {
    const { PATCH } = await import(
      "@/app/api/proposals/[proposalId]/route"
    );
    const request = new Request("http://localhost/api/proposals/test", {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    });
    return PATCH(request, {
      params: Promise.resolve({ proposalId }),
    });
  }

  it("rejects when proposal is in terminal state", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "submitted",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain("terminal state");
  });

  it("rejects when txHash is missing", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });

    const res = await callPatch("test-id", {});
    expect(res.status).toBe(400);
  });

  it("rejects when txHash is invalid format", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });

    const res = await callPatch("test-id", { txHash: "not-hex" });
    expect(res.status).toBe(400);
  });

  it("rejects when tx is NOT_FOUND on RPC", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });
    mockGetRpcServer.mockReturnValue({
      getLatestLedger: () => Promise.resolve({ sequence: 100 }),
      getTransaction: () => Promise.resolve({ status: "NOT_FOUND" }),
    });

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toContain("not found on-chain");
  });

  it("rejects when RPC returns no envelope (fail closed)", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });
    mockGetRpcServer.mockReturnValue({
      getLatestLedger: () => Promise.resolve({ sequence: 100 }),
      getTransaction: () =>
        Promise.resolve({ status: "SUCCESS", envelopeXdr: undefined }),
    });

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toContain("envelope");
  });

  it("rejects when envelope invokes wrong contract", async () => {
    const wrongEnvelope = buildInvokeContractTx(WRONG_CONTRACT_ID, "transfer", buildRealTransferArgs());
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
      expirationLedger: 999999,
    });
    mockGetRpcServer.mockReturnValue({
      getLatestLedger: () => Promise.resolve({ sequence: 100 }),
      getTransaction: () =>
        Promise.resolve({ status: "SUCCESS", envelopeXdr: wrongEnvelope }),
    });

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toContain("verification failed");
  });

  it("sets status to 'submitted' on verified SUCCESS tx", async () => {
    const args = buildRealTransferArgs();
    const correctEnvelope = buildInvokeContractTx(TEST_CONTRACT_ID, "transfer", args);
    mockGetProposal
      .mockResolvedValueOnce({
        id: "test-id",
        vaultId: TEST_CONTRACT_ID,
        status: "collecting",
        kind: "transfer",
        payloadJson: {
          destination: TEST_DESTINATION,
          asset: "native",
          amount: "100",
        },
        expirationLedger: 999999,
      })
      .mockResolvedValueOnce({
        id: "test-id",
        status: "submitted",
      });
    mockGetRpcServer.mockReturnValue({
      getLatestLedger: () => Promise.resolve({ sequence: 100 }),
      getTransaction: () =>
        Promise.resolve({ status: "SUCCESS", envelopeXdr: correctEnvelope }),
    });
    mockUpdateStatusAtomic.mockResolvedValue(true);

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(200);
    expect(mockUpdateStatusAtomic).toHaveBeenCalledWith(
      "test-id",
      "submitted",
      ["collecting", "ready"],
      "ab".repeat(32),
    );
  });

  it("sets status to 'failed' on verified FAILED tx", async () => {
    const args = buildRealTransferArgs();
    const correctEnvelope = buildInvokeContractTx(TEST_CONTRACT_ID, "transfer", args);
    mockGetProposal
      .mockResolvedValueOnce({
        id: "test-id",
        vaultId: TEST_CONTRACT_ID,
        status: "collecting",
        kind: "transfer",
        payloadJson: {
          destination: TEST_DESTINATION,
          asset: "native",
          amount: "100",
        },
        expirationLedger: 999999,
      })
      .mockResolvedValueOnce({
        id: "test-id",
        status: "failed",
      });
    mockGetRpcServer.mockReturnValue({
      getLatestLedger: () => Promise.resolve({ sequence: 100 }),
      getTransaction: () =>
        Promise.resolve({ status: "FAILED", envelopeXdr: correctEnvelope }),
    });
    mockUpdateStatusAtomic.mockResolvedValue(true);

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(200);
    expect(mockUpdateStatusAtomic).toHaveBeenCalledWith(
      "test-id",
      "failed",
      ["collecting", "ready"],
      "ab".repeat(32),
    );
  });

  it("expires proposal when ledger has passed", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 50,
    });
    mockGetRpcServer.mockReturnValue({
      getLatestLedger: () => Promise.resolve({ sequence: 100 }),
    });
    mockUpdateStatusAtomic.mockResolvedValue(true);

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain("expired");
    expect(mockUpdateStatusAtomic).toHaveBeenCalledWith(
      "test-id",
      "expired",
      ["collecting", "ready"],
    );
  });

  it("does not allow client to set status directly", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });

    const res = await callPatch("test-id", { status: "failed" });
    expect(res.status).toBe(400);
  });

  it("does not allow client to set expired status directly", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });

    const res = await callPatch("test-id", { status: "expired" });
    expect(res.status).toBe(400);
  });

  it("rejects PATCH when envelope has wrong destination in route handler", async () => {
    const wrongDest = Keypair.random().publicKey();
    const args = buildTransferArgs(wrongDest, TEST_ASSET_CONTRACT_ID, TEST_AMOUNT_STROOPS);
    const wrongEnvelope = buildInvokeContractTx(TEST_CONTRACT_ID, "transfer", args);
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {
        destination: TEST_DESTINATION,
        asset: "native",
        amount: "100",
      },
      expirationLedger: 999999,
    });
    mockGetRpcServer.mockReturnValue({
      getLatestLedger: () => Promise.resolve({ sequence: 100 }),
      getTransaction: () =>
        Promise.resolve({ status: "SUCCESS", envelopeXdr: wrongEnvelope }),
    });

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toContain("verification failed");
  });
});

// ─── Vault registration validation ──────────────────────────────────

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
      contractId: TEST_CONTRACT_ID,
      label: "Good Vault",
    });
    expect(result.success).toBe(true);
  });
});

// ─── RPC rate-limiting on public endpoints ──────────────────────────

describe("proposal GET rate-limited RPC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListSignatures.mockResolvedValue([]);
    mockCheckRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  async function callGet(proposalId: string) {
    const { GET } = await import("@/app/api/proposals/[proposalId]/route");
    const request = new Request(`http://localhost/api/proposals/${proposalId}`);
    return GET(request, { params: Promise.resolve({ proposalId }) });
  }

  it("skips RPC when rate limit is exhausted", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 8 });

    const res = await callGet("test-id");
    expect(res.status).toBe(200);
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });

  it("makes RPC call when rate limit allows", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mockGetRpcServer.mockReturnValue({
      getLatestLedger: () => Promise.resolve({ sequence: 100 }),
    });

    const res = await callGet("test-id");
    expect(res.status).toBe(200);
    expect(mockGetRpcServer).toHaveBeenCalled();
  });

  it("does not RPC-check terminal proposals", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "submitted",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });

    const res = await callGet("test-id");
    expect(res.status).toBe(200);
    expect(mockCheckRateLimit).not.toHaveBeenCalled();
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });
});

describe("network verification blocks route operations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListSignatures.mockResolvedValue([]);
    mockCheckRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  it("proposal GET returns stale data when getVerifiedRpcServer rejects", async () => {
    mockGetVerifiedRpcServer.mockRejectedValueOnce(
      new Error("RPC endpoint reports network mismatch"),
    );

    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });

    const { GET } = await import("@/app/api/proposals/[proposalId]/route");
    const request = new Request("http://localhost/api/proposals/test-id");
    const res = await GET(request, {
      params: Promise.resolve({ proposalId: "test-id" }),
    });
    // GET catches RPC errors and returns stale status
    expect(res.status).toBe(200);
  });

  it("proposal PATCH returns 502 when getVerifiedRpcServer rejects", async () => {
    mockGetVerifiedRpcServer.mockRejectedValueOnce(
      new Error("RPC endpoint reports network mismatch"),
    );

    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });

    const { PATCH } = await import("@/app/api/proposals/[proposalId]/route");
    const body = JSON.stringify({ txHash: "ab".repeat(32) });
    const request = new Request("http://localhost/api/proposals/test-id", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body,
    });
    const res = await PATCH(request, {
      params: Promise.resolve({ proposalId: "test-id" }),
    });
    expect(res.status).toBe(502);
  });

  it("signature POST returns 502 when getVerifiedRpcServer rejects", async () => {
    mockGetVerifiedRpcServer.mockRejectedValueOnce(
      new Error("RPC endpoint reports network mismatch"),
    );

    const kp = generateEd25519Keypair();
    const sig = signEd25519(kp, PAYLOAD_HASH);
    const feePayerKp = Keypair.random();

    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: feePayerKp.publicKey() },
    });
    mockListSignatures.mockResolvedValue([]);

    const { POST } = await import(
      "@/app/api/proposals/[proposalId]/signatures/route"
    );
    const body = JSON.stringify({
      signerIdHex: toHex(kp.rawPublicKey()),
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sig),
      signedVia: "freighter",
    });
    const request = new Request(
      "http://localhost/api/proposals/test-id/signatures",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      },
    );
    const res = await POST(request, {
      params: Promise.resolve({ proposalId: "test-id" }),
    });
    expect(res.status).toBe(502);
  });
});

describe("proposal PATCH rate limiting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListSignatures.mockResolvedValue([]);
  });

  async function callPatch(proposalId: string, body: unknown) {
    const { PATCH } = await import("@/app/api/proposals/[proposalId]/route");
    const request = new Request("http://localhost/api/proposals/test", {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    });
    return PATCH(request, { params: Promise.resolve({ proposalId }) });
  }

  it("returns 429 when rate-limited", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 4 });

    const res = await callPatch("test-id", { txHash: "ab".repeat(32) });
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.retryAfter).toBe(4);
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });
});

// ─── Signature route: abuse gate, crypto-first, dedup, per-signer rate limit ──

describe("signature POST route security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListSignatures.mockResolvedValue([]);
    mockCheckRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  async function callSignaturePost(
    proposalId: string,
    body: unknown,
    opts?: { realIp?: string },
  ) {
    const { POST } = await import(
      "@/app/api/proposals/[proposalId]/signatures/route"
    );
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (opts?.realIp) {
      headers["x-real-ip"] = opts.realIp;
    }
    const request = new Request(
      `http://localhost/api/proposals/${proposalId}/signatures`,
      {
        method: "POST",
        body: JSON.stringify(body),
        headers,
      },
    );
    return POST(request, { params: Promise.resolve({ proposalId }) });
  }

  it("applies abuse gate rate limit by IP before body parsing", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: Keypair.random().publicKey() },
    });
    // First call to checkRateLimit (abuse gate) rejects
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 1 });

    const res = await callSignaturePost(
      "test-id",
      { signerIdHex: "aa".repeat(32), signerKind: 0, sigDataBase64: "AAAA", signedVia: "freighter" },
      { realIp: "1.2.3.4" },
    );
    expect(res.status).toBe(429);
    expect(mockCheckRateLimit).toHaveBeenCalledWith(
      "signature-abuse-gate",
      "1.2.3.4",
      2,
    );
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });

  it("uses 'unknown' when x-real-ip is missing", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: Keypair.random().publicKey() },
    });
    // abuse gate allows, signer rate limit rejects
    mockCheckRateLimit
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 0 })
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 2 });

    const kp = generateEd25519Keypair();
    const sig = signEd25519(kp, PAYLOAD_HASH);

    await callSignaturePost("test-id", {
      signerIdHex: toHex(kp.rawPublicKey()),
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sig),
      signedVia: "freighter",
    });
    // Abuse gate was called with "unknown" (no x-real-ip)
    expect(mockCheckRateLimit).toHaveBeenCalledWith(
      "signature-abuse-gate",
      "unknown",
      2,
    );
  });

  it("rejects invalid signature before RPC lookup", async () => {
    const kp = generateEd25519Keypair();
    const signerIdHex = toHex(kp.rawPublicKey());
    const fakeSig = new Uint8Array(64).fill(0xff);

    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: Keypair.random().publicKey() },
    });

    const res = await callSignaturePost("test-id", {
      signerIdHex,
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(fakeSig),
      signedVia: "freighter",
    });
    expect(res.status).toBe(400);
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });

  it("rejects duplicate signature before RPC lookup", async () => {
    const kp = generateEd25519Keypair();
    const signerIdHex = toHex(kp.rawPublicKey());
    const sig = signEd25519(kp, PAYLOAD_HASH);

    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: Keypair.random().publicKey() },
    });
    mockListSignatures.mockResolvedValue([
      { signerIdHex, signerKind: SignerKind.Ed25519 },
    ]);

    const res = await callSignaturePost("test-id", {
      signerIdHex,
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sig),
      signedVia: "freighter",
    });
    expect(res.status).toBe(409);
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });

  it("uses per-signer rate limit key (proposalId:signerIdHex)", async () => {
    const kp = generateEd25519Keypair();
    const signerIdHex = toHex(kp.rawPublicKey());
    const sig = signEd25519(kp, PAYLOAD_HASH);

    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: Keypair.random().publicKey() },
    });
    // abuse gate allows, signer rate limit rejects
    mockCheckRateLimit
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 0 })
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 2 });

    const res = await callSignaturePost("test-id", {
      signerIdHex,
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sig),
      signedVia: "freighter",
    });
    expect(res.status).toBe(429);
    // Second rate limit call should use composite key
    expect(mockCheckRateLimit).toHaveBeenCalledWith(
      "signature-signer-verify",
      `test-id:${signerIdHex}`,
      3,
    );
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });

  it("different signers on same proposal are not cross-throttled", async () => {
    const kpA = generateEd25519Keypair();
    const kpB = generateEd25519Keypair();
    const sigA = signEd25519(kpA, PAYLOAD_HASH);
    const sigB = signEd25519(kpB, PAYLOAD_HASH);
    const feePayerKp = Keypair.random();

    const proposalBase = {
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting" as const,
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: feePayerKp.publicKey() },
    };

    // Both rate limit calls allow
    mockCheckRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });

    // Signer A
    mockGetProposal.mockResolvedValue(proposalBase);
    mockListSignatures.mockResolvedValue([]);
    mockGetRpcServer.mockReturnValue({
      getAccount: () => Promise.resolve({ sequenceNumber: () => "100" }),
    });
    vi.mocked(
      (await import("@/lib/stellar")).getVaultClient,
    ).mockReturnValue({
      listSigners: () =>
        Promise.resolve([
          { id: kpA.rawPublicKey(), kind: SignerKind.Ed25519 },
          { id: kpB.rawPublicKey(), kind: SignerKind.Ed25519 },
        ]),
    } as never);
    mockInsertSignature.mockResolvedValue([
      { id: "sig-a", proposalId: "test-id", signerIdHex: toHex(kpA.rawPublicKey()), signerKind: 0, signedVia: "freighter", createdAt: new Date() },
    ]);

    const resA = await callSignaturePost("test-id", {
      signerIdHex: toHex(kpA.rawPublicKey()),
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sigA),
      signedVia: "freighter",
    }, { realIp: "1.2.3.4" });
    expect(resA.status).toBe(201);

    // Signer B — immediately after A
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mockGetProposal.mockResolvedValue(proposalBase);
    mockListSignatures.mockResolvedValue([
      { signerIdHex: toHex(kpA.rawPublicKey()), signerKind: 0 },
    ]);
    mockGetRpcServer.mockReturnValue({
      getAccount: () => Promise.resolve({ sequenceNumber: () => "100" }),
    });
    vi.mocked(
      (await import("@/lib/stellar")).getVaultClient,
    ).mockReturnValue({
      listSigners: () =>
        Promise.resolve([
          { id: kpA.rawPublicKey(), kind: SignerKind.Ed25519 },
          { id: kpB.rawPublicKey(), kind: SignerKind.Ed25519 },
        ]),
    } as never);
    mockInsertSignature.mockResolvedValue([
      { id: "sig-b", proposalId: "test-id", signerIdHex: toHex(kpB.rawPublicKey()), signerKind: 0, signedVia: "freighter", createdAt: new Date() },
    ]);

    const resB = await callSignaturePost("test-id", {
      signerIdHex: toHex(kpB.rawPublicKey()),
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sigB),
      signedVia: "freighter",
    }, { realIp: "5.6.7.8" });
    expect(resB.status).toBe(201);

    // Verify different rate limit keys were used for signer-verify
    const signerVerifyCalls = mockCheckRateLimit.mock.calls.filter(
      (c: unknown[]) => c[0] === "signature-signer-verify",
    );
    expect(signerVerifyCalls.length).toBe(1);
    expect(signerVerifyCalls[0]![1]).toBe(`test-id:${toHex(kpB.rawPublicKey())}`);
  });

  it("same-IP signers share the IP abuse gate cooldown", async () => {
    // Two legitimate signers from the same IP: second is blocked by abuse gate
    // This documents an intentional trade-off — the client receives retryAfter
    mockCheckRateLimit
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 0 })   // A: abuse gate OK
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 0 })   // A: signer verify OK
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 1.5 }); // B: abuse gate rejects

    const kpA = generateEd25519Keypair();
    const kpB = generateEd25519Keypair();
    const feePayerKp = Keypair.random();

    const proposalBase = {
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting" as const,
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: feePayerKp.publicKey() },
    };
    mockGetProposal.mockResolvedValue(proposalBase);
    mockListSignatures.mockResolvedValue([]);
    mockGetRpcServer.mockReturnValue({
      getAccount: () => Promise.resolve({ sequenceNumber: () => "100" }),
    });
    vi.mocked(
      (await import("@/lib/stellar")).getVaultClient,
    ).mockReturnValue({
      listSigners: () =>
        Promise.resolve([
          { id: kpA.rawPublicKey(), kind: SignerKind.Ed25519 },
          { id: kpB.rawPublicKey(), kind: SignerKind.Ed25519 },
        ]),
    } as never);
    mockInsertSignature.mockResolvedValue([
      { id: "sig-a", proposalId: "test-id", signerIdHex: toHex(kpA.rawPublicKey()), signerKind: 0, signedVia: "freighter", createdAt: new Date() },
    ]);

    const sigA = signEd25519(kpA, PAYLOAD_HASH);
    const resA = await callSignaturePost("test-id", {
      signerIdHex: toHex(kpA.rawPublicKey()),
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sigA),
      signedVia: "freighter",
    }, { realIp: "10.0.0.1" });
    expect(resA.status).toBe(201);

    // Signer B from the same IP within the cooldown window
    const sigB = signEd25519(kpB, PAYLOAD_HASH);
    const resB = await callSignaturePost("test-id", {
      signerIdHex: toHex(kpB.rawPublicKey()),
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sigB),
      signedVia: "freighter",
    }, { realIp: "10.0.0.1" });
    expect(resB.status).toBe(429);
    const bodyB = await resB.json();
    expect(bodyB.retryAfter).toBe(1.5);
  });

  it("accepts valid signature from registered signer", async () => {
    const kp = generateEd25519Keypair();
    const signerIdHex = toHex(kp.rawPublicKey());
    const sig = signEd25519(kp, PAYLOAD_HASH);
    const feePayerKp = Keypair.random();

    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      payloadHashHex: PAYLOAD_HASH_HEX,
      payloadJson: { feePayerPublicKey: feePayerKp.publicKey() },
    });
    mockGetRpcServer.mockReturnValue({
      getAccount: () => Promise.resolve({ sequenceNumber: () => "100" }),
    });
    vi.mocked(
      (await import("@/lib/stellar")).getVaultClient,
    ).mockReturnValue({
      listSigners: () =>
        Promise.resolve([
          { id: kp.rawPublicKey(), kind: SignerKind.Ed25519 },
        ]),
    } as never);
    mockInsertSignature.mockResolvedValue([
      {
        id: "sig-1",
        proposalId: "test-id",
        signerIdHex,
        signerKind: SignerKind.Ed25519,
        signedVia: "freighter",
        createdAt: new Date(),
      },
    ]);

    const res = await callSignaturePost("test-id", {
      signerIdHex,
      signerKind: SignerKind.Ed25519,
      sigDataBase64: toBase64(sig),
      signedVia: "freighter",
    });
    expect(res.status).toBe(201);
  });
});

// ─── Rate-limit fail-closed behaviour ───────────────────────────────

describe("rate-limit fail-closed behaviour", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListSignatures.mockResolvedValue([]);
  });

  it("PATCH fails closed when rate-limit DB returns unexpected empty result", async () => {
    mockGetProposal.mockResolvedValue({
      id: "test-id",
      vaultId: TEST_CONTRACT_ID,
      status: "collecting",
      kind: "transfer",
      payloadJson: {},
      expirationLedger: 999999,
    });
    mockCheckRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 1 });

    const { PATCH } = await import("@/app/api/proposals/[proposalId]/route");
    const request = new Request("http://localhost/api/proposals/test", {
      method: "PATCH",
      body: JSON.stringify({ txHash: "ab".repeat(32) }),
      headers: { "content-type": "application/json" },
    });
    const res = await PATCH(request, {
      params: Promise.resolve({ proposalId: "test-id" }),
    });
    expect(res.status).toBe(429);
    expect(mockGetRpcServer).not.toHaveBeenCalled();
  });
});

// ─── Exact Content-Type parsing ─────────────────────────────────────

describe("exact Content-Type parsing", () => {
  it("rejects application/jsonp", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ contractId: TEST_CONTRACT_ID, label: "Test" }),
      headers: { "content-type": "application/jsonp" },
    });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Content-Type");
  });

  it("rejects application/json-malicious", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ contractId: TEST_CONTRACT_ID, label: "Test" }),
      headers: { "content-type": "application/json-malicious" },
    });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Content-Type");
  });

  it("rejects text/plain even with json body", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ contractId: TEST_CONTRACT_ID, label: "Test" }),
      headers: { "content-type": "text/plain" },
    });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Content-Type");
  });

  it("accepts application/json with charset=UTF-8 (uppercase)", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ contractId: TEST_CONTRACT_ID, label: "Test" }),
      headers: { "content-type": "application/json; charset=UTF-8" },
    });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(true);
  });

  it("rejects application/json with charset=latin1", async () => {
    const req = new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({ contractId: TEST_CONTRACT_ID, label: "Test" }),
      headers: { "content-type": "application/json; charset=latin1" },
    });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Content-Type");
  });

  it("rejects invalid UTF-8 inside syntactically valid JSON structure", async () => {
    // Build bytes: {"label":"<0xC0><0xAF>","contractId":"C..."}
    // 0xC0 0xAF is an overlong UTF-8 encoding — invalid per RFC 3629
    const prefix = new TextEncoder().encode('{"label":"');
    const invalidBytes = new Uint8Array([0xc0, 0xaf]);
    const suffix = new TextEncoder().encode(
      `","contractId":"${TEST_CONTRACT_ID}"}`,
    );
    const body = new Uint8Array(
      prefix.length + invalidBytes.length + suffix.length,
    );
    body.set(prefix, 0);
    body.set(invalidBytes, prefix.length);
    body.set(suffix, prefix.length + invalidBytes.length);

    const req = new Request("http://localhost/test", {
      method: "POST",
      body,
      headers: { "content-type": "application/json" },
    });
    const result = await parseBody(req, registerVaultSchema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("UTF-8");
  });
});
