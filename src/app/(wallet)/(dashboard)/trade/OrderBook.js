import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import styles from "./trade.module.css";

export function formatPrice(value) {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", {
    useGrouping: false,
    minimumFractionDigits: 2,
    maximumFractionDigits: value >= 100 ? 2 : value >= 1 ? 4 : 8,
  });
}

async function marketData(endpoint, symbol, signal) {
  const response = await fetch(
    "https://www.okx.com/api/v5/market/" + endpoint + "?instId=" +
      encodeURIComponent(symbol + "-USDT") + (endpoint === "books" ? "&sz=50" : ""),
    { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), cache: "no-store" }
  );
  if (!response.ok) throw new Error("Market feed unavailable");
  const payload = await response.json();
  if (!payload.data?.[0]) throw new Error("Pair unavailable");
  return payload.data[0];
}

function useTicker(symbol, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["ticker", symbol],
    queryFn: ({ signal }) => marketData("ticker", symbol, signal),
    refetchInterval: 30000, retry: 1,
  });
}

export function Change({ symbol }) {
  const { data } = useTicker(symbol);
  const change = (Number(data?.last) / Number(data?.open24h) - 1) * 100;
  return Number.isFinite(change) ? (
    <span title="24h price change" className={change >= 0 ? styles.up : styles.down}>
      {change > 0 ? "+" : ""}{change.toFixed(2)}%
    </span>
  ) : null;
}

function levels(rows, step, asks) {
  const grouped = new Map();
  for (const [price, amount] of rows) {
    const units = Number((Number(price) / step).toFixed(6));
    const key = asks ? Math.ceil(units) : Math.floor(units);
    grouped.set(key, (grouped.get(key) || 0) + Number(amount));
    if (grouped.size > 4) break;
  }
  const result = Array.from(grouped, ([key, amount]) => [key * step, amount]).slice(0, 4);
  return asks ? result.reverse() : result;
}

export default function OrderBook({ symbol }) {
  const { data: ticker } = useTicker(symbol, false);
  const price = Number(ticker?.last);
  const cache = useQueryClient();
  useEffect(() => {
    let socket, reconnect, flush, pending;
    let disposed = false;
    const connect = () => {
      socket = new WebSocket("wss://ws.okx.com:8443/ws/v5/public");
      socket.onopen = () => socket.send(JSON.stringify({
        op: "subscribe", args: ["books5", "tickers"].map(channel => ({channel, instId: symbol + "-USDT"})),
      }));
      socket.onmessage = event => {
        if (disposed || event.data === "pong") return;
        const msg = JSON.parse(event.data);
        const row = msg.data?.[0];
        if (!row) return;
        if (msg.arg.channel === "tickers") {
          cache.setQueryData(["ticker", symbol], row);
        } else if (row.asks && row.bids) {
          pending = row;
          if (!flush) flush = setTimeout(() => {
            cache.setQueryData(["depth", symbol], pending);
            flush = null;
          }, 500);
        }
      };
      socket.onclose = () => {
        if (!disposed) reconnect = setTimeout(connect, 5000);
      };
    };
    connect();
    return () => {
      disposed = true;
      clearTimeout(reconnect);
      clearTimeout(flush);
      socket.close();
    };
  }, [cache, symbol]);
  const { data, isError, refetch } = useQuery({
    queryKey: ["depth", symbol],
    queryFn: ({ signal }) => marketData("books", symbol, signal),
    refetchInterval: query => Date.now() - query.state.dataUpdatedAt < 4000 ? 10000 : 5000,
    retry: 1,
  });
  const last = Number(data?.bids?.[0]?.[0]) || price;
  const decimals = last >= 100 ? 2 : last >= 1 ? 4 : 8;
  const step = 10 ** -decimals;
  const asks = levels(isError ? [] : data?.asks || [], step, true);
  const bids = levels(isError ? [] : data?.bids || [], step, false);
  const max = Math.max(...[...asks, ...bids].map(([, amount]) => amount));
  const renderRows = (rows, side) => (
    <div className={styles.depth} data-side={side}>
      {rows.map(([level, amount]) => (
        <div key={level} style={{ "--depth": (amount / max) * 100 + "%" }}>
          <span>{formatPrice(level)}</span>
          <span>{Number(amount.toPrecision(4)).toLocaleString("en-US", {notation:"compact", maximumSignificantDigits:4})}</span>
        </div>
      ))}
    </div>
  );
  return (
    <aside className={styles.book} aria-label="OKX order book">
      <div className={styles.bookTitle}>Order book <small>OKX</small></div>
      <div className={styles.columns}><span>Price<br/>(USDT)</span><span>Available<br/>({symbol})</span></div>
      {isError ? <button className={styles.retry} onClick={() => refetch()}>Depth unavailable · Retry</button>
        : !data ? <small>Loading depth…</small> : renderRows(asks, "ask")}
      <div className={styles.last}>
        <strong>{formatPrice(price)}</strong>
        <small>Last price · USDT</small>
      </div>
      {renderRows(bids, "bid")}
    </aside>
  );
}
