import { generateRandomString } from "better-auth/crypto";

export const SIWE_NONCE_MIN_LENGTH = 8;
export const SIWE_NONCE_LENGTH = 32;
export const SIWE_NONCE_REGEX = /^[A-Za-z0-9]{8,}$/;

function sanitizeNonceCandidate(value) {
  return String(value || "").replace(/[^A-Za-z0-9]/g, "");
}

export function isValidSiweNonce(nonce) {
  return SIWE_NONCE_REGEX.test(String(nonce || ""));
}

export async function generateSiweSafeNonce(length = SIWE_NONCE_LENGTH) {
  if (!Number.isInteger(length) || length < SIWE_NONCE_MIN_LENGTH) {
    throw new Error(`SIWE nonce length must be >= ${SIWE_NONCE_MIN_LENGTH}`);
  }

  let nonce = "";
  while (nonce.length < length) {
    const candidate = await generateRandomString(length);
    nonce += sanitizeNonceCandidate(candidate);
  }

  return nonce.slice(0, length);
}
