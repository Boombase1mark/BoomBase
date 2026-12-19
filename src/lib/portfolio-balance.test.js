import { describe, expect, it } from "vitest";
import { accountForWallet, canTrade, resolveBalance } from "./portfolio-balance";
import { createTradeSchema } from "./validation/trades";

describe("Portfolio and trade balances", () => {
  it("accepts the same address regardless of casing and rejects a different wallet", () => {
    const user = { id: "a", ethereumAddress: "0xABC", balance: 29 };
    expect(accountForWallet(user, "0xabc")).toBe(user);
    expect(accountForWallet(user, "0xdef", true)).toBeNull();
  });
  it("requires a session for an email account", () => {
    const user = { id: "b", balance: 12 };
    expect(accountForWallet(user, "0xabc")).toBeNull();
    expect(accountForWallet(user, "0xabc", true)).toBe(user);
  });
  it.each([0, 12.34])("keeps a database balance of %s in both views", balance => {
    expect(resolveBalance({ balance }, 100)).toEqual({ available: balance, portfolioValue: balance });
  });
  it("never treats the wallet estimate as trading credit", () => {
    const view = resolveBalance(null, 125);
    expect(view.portfolioValue).toBe(125);
    expect(canTrade(1, view.available)).toBe(false);
    expect(resolveBalance(null, null).portfolioValue).toBeNull();
  });
  it("allows the full amount and rejects overspending", () => {
    expect(canTrade(12.34, 12.34)).toBe(true);
    expect(canTrade(12.35, 12.34)).toBe(false);
    expect(canTrade(0.01, 0)).toBe(false);
  });
  it.each([0, -1, Infinity, NaN, 1.001])("rejects invalid order amount %s on the server", amount => {
    expect(createTradeSchema.safeParse({ coin: "BTC", type: "UP", amount, timeframe: 60 }).success).toBe(false);
  });
});
