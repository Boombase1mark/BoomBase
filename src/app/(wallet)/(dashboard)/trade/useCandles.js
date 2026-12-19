"use client";

import { useEffect, useState } from "react";

const bars = { "1m": "1", "5m": "5", "15m": "15", "30m": "30", "1h": "60", "1d": "D" };

function feeds(symbol, interval) {
  const pair = symbol + "USDT";
  const topic = "kline." + bars[interval] + "." + pair;
  return [
    {
      name: "Binance",
      url: "https://data-api.binance.vision/api/v3/klines?symbol=" + pair + "&interval=" + interval + "&limit=100",
      rows: data => data,
      stream: "wss://data-stream.binance.vision/ws/" + pair.toLowerCase() + "@kline_" + interval,
      read: ({ k }) => k && [k.t, k.o, k.h, k.l, k.c],
    },
    {
      name: "Bybit",
      url: "https://api.bybit.com/v5/market/kline?category=spot&symbol=" + pair + "&interval=" + bars[interval] + "&limit=100",
      rows: data => data.result?.list,
      stream: "wss://stream.bybit.com/v5/public/spot",
      subscribe: { op: "subscribe", args: [topic] },
      read: msg => {
        const k = msg.topic === topic && msg.data?.[0];
        return k && [k.start, k.open, k.high, k.low, k.close];
      },
    },
    {
      name: "OKX",
      url: "https://www.okx.com/api/v5/market/candles?instId=" + symbol + "-USDT&bar=" + interval.replace("h","H").replace("d","Dutc") + "&limit=100",
      rows: data => data.data,
      stream: "wss://ws.okx.com:8443/ws/v5/business",
      subscribe: { op: "subscribe", args: [{ channel: "candle" + interval.replace("h","H").replace("d","Dutc"), instId: symbol + "-USDT" }] },
      read: msg => msg.data?.[0],
    },
  ];
}

function candle(row) {
  if (!Array.isArray(row) || row.length < 5) return null;
  const [time, open, high, low, close] = row.slice(0, 5).map(Number);
  if (![time, open, high, low, close].every(n => Number.isFinite(n) && n > 0)) return null;
  return { x: new Date(time), y: [open, high, low, close] };
}

async function snapshot(feed, signal) {
  const response = await fetch(feed.url, {
    cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(5500)]),
  });
  if (!response.ok) throw new Error("Price feed unavailable");
  const rows = feed.rows(await response.json());
  const points = Array.isArray(rows) ? rows.map(candle).filter(Boolean) : [];
  if (points.length < 2) throw new Error("Missing candle history");
  return points.sort((a,b) => a.x - b.x);
}

export function useCandles(symbol, interval) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(null);
  const key = [symbol, interval, attempt].join(":");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let socket, timer, current, lastTick = 0, failures = 0;
    const publish = (series, feed) => {
      current = series;
      setState({ key, series, historyStatus: feed.name, price: series.at(-1).y[3] });
    };

    function startStream(feed) {
      try {
        socket = new WebSocket(feed.stream);
      } catch {
        return; // The snapshot loop can still keep the chart current.
      }
      if (feed.subscribe) socket.onopen = () => socket.send(JSON.stringify(feed.subscribe));
      socket.onmessage = event => {
        if (signal.aborted || event.data === "pong") return;
        let point;
        try { point = candle(feed.read(JSON.parse(event.data))); } catch { return; }
        if (!point || point.x < current.at(-1).x) return;
        lastTick = Date.now();
        const next = current.slice();
        if (+point.x === +next.at(-1).x) next.pop();
        next.push(point);
        publish(next.slice(-100), feed);
      };
    }

    // Backfill missed intervals after a disconnect and poll if sockets are blocked.
    async function refresh(feed) {
      if (signal.aborted) return;
      const started = Date.now();
      try {
        const points = await snapshot(feed, signal);
        if (signal.aborted) return;
        failures = 0;
        if (lastTick >= started) {
          const latest = current.at(-1);
          if (latest.x >= points.at(-1).x) {
            if (+latest.x === +points.at(-1).x) points.pop();
            points.push(latest);
          }
        }
        if (points.at(-1).x >= current.at(-1).x) publish(points, feed);
      } catch {
        if (signal.aborted) return;
        if (++failures >= 3 && Date.now() - lastTick > 25000) {
          socket?.close();
          setAttempt(n => n + 1);
          return;
        }
      }
      if (!socket || socket.readyState === WebSocket.CLOSED) startStream(feed);
      schedule(feed);
    }

    function schedule(feed) {
      timer = setTimeout(() => refresh(feed), Date.now() - lastTick < 8000 ? 15000 : 5000);
    }

    async function load() {
      if (/^[A-Z0-9]{1,25}$/.test(symbol) && bars[interval]) {
        const sources = feeds(symbol, interval);
        for (const feed of sources) {
          try {
            const points = await snapshot(feed, signal);
            if (signal.aborted) return;
            publish(points, feed);
            startStream(feed);
            schedule(feed);
            return;
          } catch {
            if (signal.aborted) return;
          }
        }
      }
      setState({ key, series: [], error: "Candle history unavailable for " + symbol + "/USDT." });
    }
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
      socket?.close();
    };
  }, [key, symbol, interval]);

  const active = state?.key === key ? state : null;
  return {
    ...active,
    loading: !active,
    retry: () => setAttempt(n => n + 1),
  };
}
