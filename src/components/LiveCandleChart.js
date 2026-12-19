"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./LiveCandleChart.module.css";

const REFRESH_MS = 60_000;
const RETRY_MS = 10_000;
const AXIS_W = 72; // right-hand price axis
const PAD_Y = 10;

const usd = (n, digits = 2) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const hhmm = (t) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

function niceStep(range, ticks) {
  const raw = range / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

export default function LiveCandleChart({ symbol = "BTC" }) {
  const [candles, setCandles] = useState(null); // null = loading, [] = unavailable
  const [hover, setHover] = useState(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const plotRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let timer;
    const load = async () => {
      let ok = false;
      try {
        const res = await fetch(`/api/prices/ohlc?symbol=${symbol}`, { cache: "no-store" });
        const json = await res.json();
        ok = json.success && json.candles?.length > 0;
        if (!cancelled && ok) setCandles(json.candles);
      } catch {}
      if (cancelled) return;
      if (!ok) setCandles((prev) => prev ?? []);
      // retry quickly after a failure (CoinGecko rate limits), otherwise refresh each minute
      timer = setTimeout(load, ok ? REFRESH_MS : RETRY_MS);
    };
    load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [symbol]);

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const chart = useMemo(() => {
    if (!candles?.length || !size.w) return null;
    const lo = Math.min(...candles.map((c) => c.l));
    const hi = Math.max(...candles.map((c) => c.h));
    const span = hi - lo || 1;
    const min = lo - span * 0.06;
    const max = hi + span * 0.06;
    const plotW = size.w - AXIS_W;
    const plotH = size.h;
    const y = (p) => PAD_Y + (1 - (p - min) / (max - min)) * (plotH - PAD_Y * 2);
    const slot = plotW / candles.length;
    const bodyW = Math.max(1, Math.min(14, slot * 0.62));
    const step = niceStep(max - min, 4);
    const ticks = [];
    for (let v = Math.ceil(min / step) * step; v <= max; v += step) ticks.push(v);
    const timeIdx = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (candles.length - 1)));
    return { y, slot, bodyW, plotW, plotH, ticks, timeIdx, step };
  }, [candles, size]);

  const first = candles?.[0];
  const last = candles?.at(-1);
  const change = first && last ? ((last.c - first.o) / first.o) * 100 : null;
  const shown = hover != null && candles ? candles[hover] : last;

  const onMove = (e) => {
    if (!chart) return;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    if (x > chart.plotW) return setHover(null);
    setHover(Math.max(0, Math.min(candles.length - 1, Math.floor(x / chart.slot))));
  };

  return (
    <figure className={styles.card}>
      <figcaption className={styles.header}>
        <div className={styles.asset}>
          <span className={styles.coin} aria-hidden="true">₿</span>
          <div>
            <strong>Bitcoin</strong>
            <span>BTC / USD · 30m</span>
          </div>
        </div>
        <span className={styles.live}>
          <i className={candles?.length ? styles.dotLive : styles.dotOff} />
          {candles === null ? "Loading" : candles.length ? "Live" : "Offline"}
        </span>
      </figcaption>

      <div className={styles.quote}>
        {last ? (
          <>
            <span className={styles.price}>${usd(last.c)}</span>
            <span className={change >= 0 ? styles.pillUp : styles.pillDown}>
              {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(2)}%
              <small>24h</small>
            </span>
          </>
        ) : (
          <span className={styles.priceSkeleton} />
        )}
      </div>

      <dl className={styles.ohlc}>
        {[["O", "o"], ["H", "h"], ["L", "l"], ["C", "c"]].map(([label, k]) => (
          <div key={k}>
            <dt>{label}</dt>
            <dd className={shown && shown.c < shown.o ? styles.textDown : styles.textUp}>
              {shown ? usd(shown[k], 0) : "—"}
            </dd>
          </div>
        ))}
        <div className={styles.ohlcTime}>{shown ? hhmm(shown.t) : ""}</div>
      </dl>

      <div
        ref={plotRef}
        className={styles.plot}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label={last ? `Bitcoin 24 hour candlestick chart, last price $${usd(last.c)}` : "Bitcoin price chart"}
      >
        {chart && (
          <svg width={size.w} height={size.h} className={styles.svg}>
            {chart.ticks.map((v) => (
              <g key={v}>
                <line x1={0} x2={chart.plotW} y1={chart.y(v)} y2={chart.y(v)} className={styles.grid} />
                <text x={size.w - 4} y={chart.y(v) + 4} className={styles.axisText} textAnchor="end">
                  {usd(v, chart.step < 1 ? 2 : 0)}
                </text>
              </g>
            ))}

            {candles.map((c, i) => {
              const cx = i * chart.slot + chart.slot / 2;
              const up = c.c >= c.o;
              const top = chart.y(Math.max(c.o, c.c));
              const bodyH = Math.max(1, chart.y(Math.min(c.o, c.c)) - top);
              return (
                <g key={c.t} className={up ? styles.up : styles.down} opacity={hover == null || hover === i ? 1 : 0.55}>
                  <line x1={cx} x2={cx} y1={chart.y(c.h)} y2={chart.y(c.l)} className={styles.wick} />
                  <rect x={cx - chart.bodyW / 2} y={top} width={chart.bodyW} height={bodyH} rx={1} />
                </g>
              );
            })}

            {/* last price line + tag */}
            <line
              x1={0} x2={chart.plotW}
              y1={chart.y(last.c)} y2={chart.y(last.c)}
              className={change >= 0 ? styles.lastLineUp : styles.lastLineDown}
            />
            <g transform={`translate(${chart.plotW + 2}, ${chart.y(last.c) - 10})`}>
              <rect width={AXIS_W - 4} height={20} rx={4} className={change >= 0 ? styles.tagUp : styles.tagDown} />
              <text x={(AXIS_W - 4) / 2} y={14} textAnchor="middle" className={styles.tagText}>
                {usd(last.c, 0)}
              </text>
            </g>

            {hover != null && (
              <line
                x1={hover * chart.slot + chart.slot / 2} x2={hover * chart.slot + chart.slot / 2}
                y1={0} y2={chart.plotH}
                className={styles.crosshair}
              />
            )}
          </svg>
        )}
        {candles?.length === 0 && <p className={styles.empty}>Market data is unavailable right now.</p>}
      </div>

      <div className={styles.times} style={{ paddingRight: AXIS_W }} aria-hidden="true">
        {chart
          ? chart.timeIdx.map((i) => <span key={i}>{hhmm(candles[i].t)}</span>)
          : <span>&nbsp;</span>}
      </div>
    </figure>
  );
}
