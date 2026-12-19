const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

function symbolToId(symbol) {
  const map = {
    BTC: "bitcoin",
    PAXG: "pax-gold",
    TRX: "tron",
    SOL: "solana",
    XRP: "ripple",
    BNB: "binancecoin",
    HYPE: "hyperliquid",
    ETH: "ethereum",
    USDT: "tether",
    USDC: "usd-coin",
  };
  return map[symbol?.toUpperCase()] || symbol?.toLowerCase();
}

export async function getSpot(symbol) {
  let id = symbolToId(symbol);
  if (id === symbol.toLowerCase()) {
    // Use the same market-cap ordering as the market page for unlisted tickers.
    const markets = await fetch(COINGECKO_BASE + "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1", {
      next: { revalidate: 60 }, signal: AbortSignal.timeout(8000),
    });
    if (!markets.ok) throw new Error("Market lookup unavailable");
    const match = (await markets.json()).find(coin => coin.symbol.toUpperCase() === symbol.toUpperCase());
    if (!match) throw new Error("Unknown trading pair");
    id = match.id;
  }
  const url = `${COINGECKO_BASE}/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd`;
  const res = await fetch(url, { next: { revalidate: 10 }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("Failed to fetch spot price");
  const json = await res.json();
  const price = json?.[id]?.usd;
  if (!Number.isFinite(price) || price <= 0) throw new Error("Symbol not found");
  return { symbol: symbol.toUpperCase(), usd: price, at: new Date() };
}

export async function getAt(symbol, timestampMs) {
  const id = symbolToId(symbol);
  const from = Math.floor((timestampMs - 60_000) / 1000);
  const to = Math.floor((timestampMs + 60_000) / 1000);
  const url = `${COINGECKO_BASE}/coins/${encodeURIComponent(
    id
  )}/market_chart/range?vs_currency=usd&from=${from}&to=${to}`;
  const res = await fetch(url, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch historical price");
  const json = await res.json();
  const prices = json?.prices || [];
  if (!prices.length) throw new Error("No price data");
  // Pick closest price to timestamp
  let closest = prices[0];
  let minDiff = Math.abs(closest[0] - timestampMs);
  for (const p of prices) {
    const diff = Math.abs(p[0] - timestampMs);
    if (diff < minDiff) {
      closest = p;
      minDiff = diff;
    }
  }
  return { symbol: symbol.toUpperCase(), usd: closest[1], at: new Date(closest[0]) };
}

export async function getOHLC(symbol, days = 1) {
  const id = symbolToId(symbol);
  const url = `${COINGECKO_BASE}/coins/${encodeURIComponent(
    id
  )}/ohlc?vs_currency=usd&days=${days}`;
  const res = await fetch(url, { next: { revalidate: 60 } });
  if (!res.ok) throw new Error("Failed to fetch OHLC");
  return res.json();
}


