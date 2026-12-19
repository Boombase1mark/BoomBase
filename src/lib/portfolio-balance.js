export function accountForWallet(user, address, allowEmail = false) {
  if (!address || !user?.id) return null;
  const linked = user.ethereumAddress || user.email?.match(/^0x[a-f0-9]{40}(?=@)/i)?.[0];
  if (!linked) return allowEmail ? user : null;
  return linked.toLowerCase() === address.toLowerCase() ? user : null;
}

export function resolveBalance(account, walletValue) {
  const available = Number.isFinite(account?.balance) ? account.balance : null;
  return {
    available,
    portfolioValue: available ?? (Number.isFinite(walletValue) ? walletValue : null),
  };
}

export function canTrade(amount, available) {
  return Number.isFinite(amount) && amount > 0 && Number.isFinite(available) && amount <= available;
}
