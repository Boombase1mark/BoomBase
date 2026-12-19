import { describe, expect, it } from "vitest";
import { buildPreparedSiweMessage, validateSiwePayload } from "./siwe-payload";

const validPayload = {
  domain: "coincents.co",
  address: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
  uri: "https://coincents.co",
  chainId: 1,
  nonce: "abcDEF1234",
};

describe("SIWE payload validation", () => {
  it("accepts a valid payload", () => {
    const result = validateSiwePayload(validPayload);
    expect(result.ok).toBe(true);
  });

  it("rejects non-alphanumeric nonce", () => {
    const result = validateSiwePayload({ ...validPayload, nonce: "abc_12345" });
    expect(result.ok).toBe(false);
    expect(result.code).toBe("INVALID_NONCE");
  });

  it("rejects domain with protocol", () => {
    const result = validateSiwePayload({
      ...validPayload,
      domain: "https://coincents.co",
    });
    expect(result.ok).toBe(false);
    expect(result.code).toBe("INVALID_DOMAIN");
  });

  it("rejects invalid URI", () => {
    const result = validateSiwePayload({ ...validPayload, uri: "not-a-url" });
    expect(result.ok).toBe(false);
    expect(result.code).toBe("INVALID_URI");
  });
});

describe("SIWE message preparation", () => {
  it("builds a SIWE message for valid input", () => {
    const message = buildPreparedSiweMessage(validPayload);
    expect(message).toContain("coincents.co wants you to sign in");
    expect(message).toContain("Nonce: abcDEF1234");
  });

  it("throws a typed error for invalid nonce", () => {
    expect(() =>
      buildPreparedSiweMessage({ ...validPayload, nonce: "bad nonce" }),
    ).toThrowError(/nonce/i);
  });
});
