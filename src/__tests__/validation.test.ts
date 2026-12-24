import { describe, it, expect } from "vitest";
import {
  contractIdSchema,
  hexBytes32Schema,
  stellarAddressSchema,
  registerVaultSchema,
  createProposalSchema,
  addSignatureSchema,
  validateContractId,
  validateHexBytes32,
} from "@/lib/validation";

describe("validation schemas", () => {
  describe("stellarAddressSchema", () => {
    it("accepts valid G address", () => {
      const result = stellarAddressSchema.safeParse(
        "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7",
      );
      expect(result.success).toBe(true);
    });

    it("accepts valid C address", () => {
      const result = stellarAddressSchema.safeParse(
        "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT",
      );
      expect(result.success).toBe(true);
    });

    it("rejects too-short address", () => {
      expect(stellarAddressSchema.safeParse("GABC").success).toBe(false);
    });

    it("rejects lowercase", () => {
      expect(
        stellarAddressSchema.safeParse(
          "gaazi4tcr3ty5ojhctjc2a4qsy6cjwjh5iajtgkin2er7lbnvkoccwn7",
        ).success,
      ).toBe(false);
    });
  });

  describe("contractIdSchema", () => {
    it("accepts valid contract ID starting with C", () => {
      expect(
        contractIdSchema.safeParse(
          "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT",
        ).success,
      ).toBe(true);
    });

    it("rejects G address", () => {
      expect(
        contractIdSchema.safeParse(
          "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7",
        ).success,
      ).toBe(false);
    });
  });

  describe("hexBytes32Schema", () => {
    it("accepts 64-char hex", () => {
      expect(
        hexBytes32Schema.safeParse("a".repeat(64)).success,
      ).toBe(true);
    });

    it("rejects uppercase hex", () => {
      expect(
        hexBytes32Schema.safeParse("A".repeat(64)).success,
      ).toBe(false);
    });

    it("rejects wrong length", () => {
      expect(hexBytes32Schema.safeParse("ab".repeat(31)).success).toBe(false);
    });
  });

  describe("registerVaultSchema", () => {
    it("accepts valid input", () => {
      const result = registerVaultSchema.safeParse({
        contractId:
          "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT",
        label: "Test Vault",
      });
      expect(result.success).toBe(true);
    });

    it("rejects missing contractId", () => {
      expect(
        registerVaultSchema.safeParse({ label: "Test" }).success,
      ).toBe(false);
    });
  });

  describe("createProposalSchema", () => {
    const valid = {
      kind: "transfer" as const,
      title: "Send XLM",
      payloadJson: { amount: "100" },
      authEntryXdr: "AAAA",
      payloadHashHex: "b".repeat(64),
      nonce: "12345",
      expirationLedger: 100000,
    };

    it("accepts valid proposal", () => {
      expect(createProposalSchema.safeParse(valid).success).toBe(true);
    });

    it("rejects invalid kind", () => {
      expect(
        createProposalSchema.safeParse({ ...valid, kind: "invalid" }).success,
      ).toBe(false);
    });

    it("rejects empty title", () => {
      expect(
        createProposalSchema.safeParse({ ...valid, title: "" }).success,
      ).toBe(false);
    });
  });

  describe("addSignatureSchema", () => {
    const valid = {
      signerIdHex: "c".repeat(64),
      signerKind: 0,
      sigDataBase64: "dGVzdA==",
      signedVia: "freighter" as const,
    };

    it("accepts valid signature", () => {
      expect(addSignatureSchema.safeParse(valid).success).toBe(true);
    });

    it("rejects invalid signer kind", () => {
      expect(
        addSignatureSchema.safeParse({ ...valid, signerKind: 5 }).success,
      ).toBe(false);
    });

    it("rejects invalid signedVia", () => {
      expect(
        addSignatureSchema.safeParse({ ...valid, signedVia: "magic" }).success,
      ).toBe(false);
    });
  });

  describe("helper functions", () => {
    it("validateContractId returns true for valid ID", () => {
      expect(
        validateContractId(
          "CDPMUPPXH35FDY24TOUYAL5BVVGSNDAF6ZSZ2MKZUT2E5CJE525ITQQT",
        ),
      ).toBe(true);
    });

    it("validateHexBytes32 returns true for valid hex", () => {
      expect(validateHexBytes32("d".repeat(64))).toBe(true);
    });

    it("validateHexBytes32 returns false for bad hex", () => {
      expect(validateHexBytes32("xyz")).toBe(false);
    });
  });
});
