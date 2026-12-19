import { describe, expect, it } from "vitest";
import {
  SIWE_NONCE_LENGTH,
  SIWE_NONCE_REGEX,
  generateSiweSafeNonce,
  isValidSiweNonce,
} from "./siwe-nonce";

describe("SIWE nonce contract", () => {
  it("validates nonce format", () => {
    expect(isValidSiweNonce("abcdEFGH1234")).toBe(true);
    expect(isValidSiweNonce("abc_12345")).toBe(false);
    expect(isValidSiweNonce("abc 12345")).toBe(false);
    expect(isValidSiweNonce("short7")).toBe(false);
  });

  it("generates nonce with expected length and charset", async () => {
    const nonce = await generateSiweSafeNonce();
    expect(nonce).toHaveLength(SIWE_NONCE_LENGTH);
    expect(SIWE_NONCE_REGEX.test(nonce)).toBe(true);
  });

  it("generates valid values repeatedly", async () => {
    const samples = await Promise.all(
      Array.from({ length: 20 }, () => generateSiweSafeNonce()),
    );
    for (const nonce of samples) {
      expect(SIWE_NONCE_REGEX.test(nonce)).toBe(true);
    }
  });
});
