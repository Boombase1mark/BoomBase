// An on-chain snapshot supplies trading credit only. No assets were deposited.
export const openingCreditLog = {
  where: { action: "WALLET_OPENING_CREDIT" },
  select: { metadata: true },
  take: 1,
};

export function accountBalances(user) {
  if (!user) return null;
  const { auditLogs, ...account } = user;
  const openingCredit = auditLogs?.[0]?.metadata?.amount ?? 0;
  return {
    ...account,
    openingCredit,
    withdrawable: Math.max(0, Math.floor((account.balance - openingCredit) * 100 + 1e-7) / 100),
  };
}

export function valueHoldings(holdings, prices) {
  let total = 0;
  for (const [asset, quantity] of Object.entries(holdings)) {
    if (!Number.isFinite(quantity) || quantity < 0) throw new Error("Invalid quantity");
    if (!quantity) continue;
    const price = prices[asset]?.usd;
    if (!Number.isFinite(price) || price <= 0) throw new Error("Missing wallet price");
    total += quantity * price;
  }
  const cents = Math.round(total * 100);
  if (!Number.isSafeInteger(cents)) throw new Error("Invalid wallet value");
  return cents / 100;
}
