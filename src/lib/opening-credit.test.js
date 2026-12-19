import { describe, expect, it } from "vitest";
import { valueHoldings, accountBalances } from "./opening-credit";
import { createTradeSchema } from "./validation/trades";

describe("Initial wallet credit", () => {
  it("values supported holdings once in USD", () => {
    expect(valueHoldings({ ethereum: .125, tether: 10, "usd-coin": 25.56 },
      { ethereum: { usd: 2000 }, tether: { usd: 1 }, "usd-coin": { usd: 1 } })).toBe(285.56);
  });
  it("accepts empty wallets but never guesses a missing quote", () => {
    expect(valueHoldings({ ethereum: 0, tether: 0 }, {})).toBe(0);
    expect(() => valueHoldings({ ethereum: .1 }, {})).toThrow();
    expect(() => valueHoldings({ ethereum: Infinity }, {})).toThrow();
  });
  it("excludes the initial credit from withdrawal requests", () => {
    const auditLogs = [{ metadata: { amount: 103.44 } }];
    expect(accountBalances({balance: 103.44, auditLogs}).withdrawable).toBe(0);
    expect(accountBalances({balance: 63.44, auditLogs}).withdrawable).toBe(0);
    expect(accountBalances({balance: 123.54, auditLogs}).withdrawable).toBe(20.1);
    expect(accountBalances({balance: 123.54, auditLogs: []}).withdrawable).toBe(123.54);
  });
  it("only accepts durations offered in the trade ticket", () => {
    const trade = {coin: "BTC", type: "DOWN", amount: 20};
    for (const timeframe of [60,120,180,360,600,1200,3600]) {
      expect(createTradeSchema.safeParse({...trade, timeframe}).success).toBe(true);
    }
    expect(createTradeSchema.safeParse({...trade, timeframe: 99}).success).toBe(false);
  });
});
