export function rankCoins(coins, section) {
  if (section === "All" || section === "Favourites") return coins;

  const field = section === "Hot" ? "priceChange" : "marketCapChange";
  const direction = section === "Loser" ? -1 : 1;
  return coins
    .filter((coin) => Number.isFinite(coin[field]) && direction * coin[field] > 0)
    .sort((a, b) => direction * (b[field] - a[field]));
}
