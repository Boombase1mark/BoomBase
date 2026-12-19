import { SiweMessage } from "siwe";
import { isValidSiweNonce } from "./siwe-nonce";

const DOMAIN_REGEX = /^(?=.{1,255}$)([A-Za-z0-9-]+\.)*[A-Za-z0-9-]+$/;

function fail(code, reason) {
  return { ok: false, code, reason };
}

export function validateSiwePayload({ domain, address, uri, chainId, nonce }) {
  if (!domain || !DOMAIN_REGEX.test(domain) || /\s/.test(domain) || domain.includes("://")) {
    return fail("INVALID_DOMAIN", "SIWE domain must be a valid hostname without protocol.");
  }

  if (!address || typeof address !== "string" || !address.startsWith("0x")) {
    return fail("INVALID_ADDRESS", "SIWE address must be an EVM address.");
  }

  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    return fail("INVALID_URI", "SIWE uri must be a valid absolute URL.");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    return fail("INVALID_URI", "SIWE uri must use http or https.");
  }

  if (!Number.isInteger(chainId) || chainId <= 0) {
    return fail("INVALID_CHAIN_ID", "SIWE chain id must be a positive integer.");
  }

  if (!isValidSiweNonce(nonce)) {
    return fail(
      "INVALID_NONCE",
      "SIWE nonce must be alphanumeric and at least 8 characters.",
    );
  }

  return { ok: true };
}

export function buildPreparedSiweMessage(payload) {
  const validation = validateSiwePayload(payload);
  if (!validation.ok) {
    const err = new Error(validation.reason);
    err.code = validation.code;
    throw err;
  }

  const message = new SiweMessage({
    domain: payload.domain,
    address: payload.address,
    uri: payload.uri,
    version: "1",
    chainId: payload.chainId,
    nonce: payload.nonce,
  });

  return message.prepareMessage();
}
