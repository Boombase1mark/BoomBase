import { NextResponse } from "next/server";
import { getOHLC } from "@/lib/price-service";

const ALLOWED = new Set(["BTC", "ETH"]);
const TTL_MS = 60_000;
// Last good response per symbol: CoinGecko's free tier rate-limits (429) often,
// so serve the cached copy while fresh and fall back to it (stale) on errors.
const cache = new Map();

// GET /api/prices/ohlc?symbol=BTC — last 24h of 30-minute candles from CoinGecko
export async function GET(request) {
  const symbol = (new URL(request.url).searchParams.get("symbol") || "BTC").toUpperCase();
  if (!ALLOWED.has(symbol)) {
    return NextResponse.json({ success: false, error: "Unsupported symbol" }, { status: 400 });
  }

  const cached = cache.get(symbol);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return NextResponse.json({ success: true, symbol, candles: cached.candles });
  }

  try {
    const rows = await getOHLC(symbol, 1);
    const candles = (Array.isArray(rows) ? rows : [])
      .filter((r) => Array.isArray(r) && r.length >= 5 && r.slice(1, 5).every(Number.isFinite))
      .map(([t, o, h, l, c]) => ({ t, o, h, l, c }));
    if (!candles.length) throw new Error("No candles");
    cache.set(symbol, { at: Date.now(), candles });
    return NextResponse.json({ success: true, symbol, candles });
  } catch (error) {
    if (cached) {
      return NextResponse.json({ success: true, symbol, candles: cached.candles, stale: true });
    }
    console.error("Error fetching OHLC:", error.message);
    return NextResponse.json({ success: false, symbol, candles: [] }, { status: 502 });
  }
}
