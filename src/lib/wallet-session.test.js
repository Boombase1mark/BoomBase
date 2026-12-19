import { afterEach, expect, it, vi } from "vitest";
import { readWalletSession } from "./wallet-session";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("recovers from a temporary server failure", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ userId: "abc" }));
  vi.stubGlobal("fetch", fetch);
  await expect(readWalletSession()).resolves.toEqual({ id: "abc" });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("treats missing and expired sessions as signed out", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ userId: null }))
    .mockResolvedValueOnce(new Response(null, { status: 401 })));
  await expect(readWalletSession()).resolves.toBeNull();
  await expect(readWalletSession()).resolves.toBeNull();
});

it("stops after two timeouts", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn((url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  }));
  vi.stubGlobal("fetch", fetch);
  const result = expect(readWalletSession()).rejects.toThrow("interrupted");
  await vi.runAllTimersAsync();
  await result;
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("does not retry rate limits or accept a user without a session", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ user: { id: "abc" } }));
  vi.stubGlobal("fetch", fetch);
  await expect(readWalletSession()).rejects.toThrow("Too many");
  await expect(readWalletSession()).rejects.toThrow("Unexpected");
  expect(fetch).toHaveBeenCalledTimes(2);
});
