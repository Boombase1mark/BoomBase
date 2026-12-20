"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import Link from "next/link";
import styles from "./trade.module.css";
import { usePortfolioBalance } from "@/hooks/usePortfolioBalance";
import { getReturnPercentage } from "@/lib/trade-return";
import { canTrade } from "@/lib/portfolio-balance";
import { MARKET_FALLBACK } from "@/lib/market-fallback";
import MarketList from "../market/MarketList";
import { useCandles } from "./useCandles";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import OrderBook, { Change, formatPrice } from "./OrderBook";
import Favourite from "./Favourite";

// Dynamic import to avoid SSR issues with ApexCharts
const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });

const sortTrades = (list = []) => {
  return [...list].sort((a, b) => {
    const aTime = new Date(a?.createdAt || a?.priceOpenAt || 0).getTime();
    const bTime = new Date(b?.createdAt || b?.priceOpenAt || 0).getTime();
    return bTime - aTime;
  });
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const tradeAssets = MARKET_FALLBACK
  .filter(asset => asset.symbol !== "MATIC")
  .map(({ id, symbol, name, image }) => ({ id, symbol, name, image }));

export default function TradeWorkspace({ initialSymbol = "BTC", embedded = false }) {
  const {
    walletAddress, account, available: availableBalance,
    portfolioValue, refreshBalance, loadingBalance, retryBalance,
    authenticated, verifyWallet, prepareSignIn, walletError,
  } = usePortfolioBalance();
  const userId = account?.id;
  const [submitting, setSubmitting] = useState(false);
  const [selectedSymbol, setSelectedSymbol] = useState(initialSymbol);
  const [expandedSymbol, setExpandedSymbol] = useState(null);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const symbol = embedded ? selectedSymbol : initialSymbol;
  const [interval, setIntervalState] = useState("1m");
  const [amountInput, setAmountInput] = useState("");
  const [timeframe, setTimeframe] = useState(60);
  const [activeTrades, setActiveTrades] = useState([]);
  const [completedTrades, setCompletedTrades] = useState([]);
  const [tradesTab, setTradesTab] = useState("active"); // "active" | "history"
  const confirmation = useRef(null);
  const [authorizing, setAuthorizing] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [verification, setVerification] = useState(null);
  const [verificationAttempt, setVerificationAttempt] = useState(0);
  const [pendingDirection, setPendingDirection] = useState(null);
  const [countdowns, setCountdowns] = useState({});

  // Candlestick data (historical + realtime)
  const {
    series = [],
    price,
    loading,
    error: chartError,
    retry: retryChart,
    historyStatus,
  } = useCandles(symbol, interval);

  const latestFetchRef = useRef(0);

  const parsedAmount = useMemo(() => {
    const value = parseFloat(amountInput);
    if (!Number.isFinite(value)) return 0;
    return value;
  }, [amountInput]);
  const isAmountValid = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const withinBalance = canTrade(parsedAmount, availableBalance);
  const exceedsBalance = availableBalance !== null && isAmountValid && !withinBalance;
  const loadTrades = useCallback(async () => {
    if (!userId) return;
    const fetchId = ++latestFetchRef.current;
    try {
      const [activeRes, historyRes] = await Promise.all([
        fetch(`/api/trades?userId=${userId}&status=PENDING`, {
          cache: "no-store",
          credentials: "include",
        }),
        fetch(`/api/trades?userId=${userId}&completed=true`, {
          cache: "no-store",
          credentials: "include",
        }),
      ]);

      const [activeData, historyData] = await Promise.all([
        activeRes.json(),
        historyRes.json(),
      ]);

      if (fetchId !== latestFetchRef.current) {
        return;
      }

      if (activeRes.ok && activeData?.success) {
        setActiveTrades(sortTrades(activeData.trades || []));
      }
      if (historyRes.ok && historyData?.success) {
        setCompletedTrades(sortTrades(historyData.trades || []));
      }
    } catch (error) {
      console.error("Failed to fetch trades:", error);
    }
  }, [userId]);

  const options = useMemo(() => ({
    chart: {
      type: "candlestick", background: "transparent", foreColor: "#b4bfb1",
      animations: { enabled: false }, toolbar: { show: false },
      zoom: { enabled: false },
    },
    xaxis: { type: "datetime", tickAmount: 4, labels: { datetimeUTC: false } },
    yaxis: { opposite: true, tickAmount: 5, labels: { formatter: formatPrice } },
    grid: { borderColor: "#344634", xaxis: { lines: { show: true } } },
    plotOptions: { candlestick: { colors: { upward: "#59dfa6", downward: "#ff8981" } } },
    tooltip: { shared: false, theme: "dark" },
    theme: { mode: "dark" },
  }), []);

  const durations = useMemo(
    () => [
      { label: "60s", seconds: 60 },
      { label: "120s", seconds: 120 },
      { label: "180s", seconds: 180 },
      { label: "360s", seconds: 360 },
      { label: "600s", seconds: 600 },
      { label: "1200s", seconds: 1200 },
      { label: "3600s", seconds: 3600 },
    ],
    []
  );

  const intervals = ["1m", "5m", "15m", "30m", "1h", "1d"];
  const handleAmountInputChange = (value) => {
    if (value === "") {
      setAmountInput("");
      return;
    }
    const sanitized = value.replace(/,/g, "");
    if (/^\d*(\.\d{0,2})?$/.test(sanitized)) {
      setAmountInput(sanitized);
    }
  };

  // Show confirmation modal instead of immediate trade
  const handleTradeClick = (direction) => {
    if (!userId) {
      alert("Please connect your wallet to place a trade.");
      return;
    }
    if (!isAmountValid) {
      alert("Please enter a valid amount.");
      return;
    }
    if (!withinBalance || submitting) {
      alert("Insufficient balance for this trade.");
      return;
    }
    setPendingDirection(direction);
    setShowConfirmModal(true);
  };

  // A late wallet approval must never submit a cancelled or abandoned order.
  useEffect(() => {
    confirmation.current = null;
    setAuthorizing(false);
    setShowConfirmModal(false);
  }, [walletAddress, userId, symbol]);

  useEffect(() => () => { confirmation.current = null; }, []);

  useEffect(() => {
    setVerification(null);
    if (!showConfirmModal || authenticated || !userId) return;
    let current = true;
    prepareSignIn().then(
      (challenge) => { if (current) setVerification({ challenge }); },
      (error) => { if (current) setVerification({ error: error.message }); },
    );
    return () => { current = false; };
  }, [showConfirmModal, authenticated?.id, userId, prepareSignIn, verificationAttempt]);

  const cancelReview = () => {
    confirmation.current = null;
    setAuthorizing(false);
    setShowConfirmModal(false);
  };

  // Only an explicit confirmation can initiate the order request.
  const confirmTrade = async () => {
    if (!userId || !pendingDirection || !withinBalance || submitting || confirmation.current) return;
    if (!authenticated && !verification?.challenge) return;
    const attempt = {};
    confirmation.current = attempt;
    setAuthorizing(true);
    const verifyingWallet = !authenticated;
    const authorized = await verifyWallet(verifyingWallet
      ? { challenge: verification.challenge }
      : { sessionOnly: true });
    if (confirmation.current !== attempt) return;
    confirmation.current = null;
    setAuthorizing(false);
    if (verifyingWallet) {
      if (!authorized) setVerificationAttempt(value => value + 1);
      return;
    }
    if (!authorized) return;
    setShowConfirmModal(false);
    setSubmitting(true);
    try {
      const res = await fetch("/api/trades/create/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedUserId: userId,
          coin: symbol,
          type: pendingDirection.toUpperCase(),
          amount: parsedAmount,
          timeframe: Number(timeframe),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to create trade");
        return;
      }
      const newTrade = data.trade;
      // A notification only prompts a fresh authenticated read. It carries no order details.
      try {
        const updates = new BroadcastChannel("boombase-trades");
        updates.postMessage("created");
        updates.close();
      } catch { /* Cross-device polling also covers browsers without BroadcastChannel. */ }
      setActiveTrades((prev) => [newTrade, ...prev.filter(t => t.id !== newTrade.id)]);
      loadTrades();
      setAmountInput("");
    } catch (e) {
      console.error("Create trade failed:", e);
      void loadTrades();
      alert("Could not confirm the order. Check Active trades before trying again.");
    } finally {
      try {
        await refreshBalance();
      } finally {
        setSubmitting(false);
        setPendingDirection(null);
      }
    }
  };

  // Countdown timer for active trades
  useEffect(() => {
    if (activeTrades.length === 0) return;

    const updateCountdowns = () => {
      const now = Date.now();
      const newCountdowns = {};

      activeTrades.forEach((trade) => {
        if (trade.status !== "PENDING") return;
        const openTime = new Date(trade.priceOpenAt || trade.createdAt).getTime();
        const endTime = openTime + trade.timeframe * 1000;
        const remaining = Math.max(0, Math.floor((endTime - now) / 1000));
        newCountdowns[trade.id] = remaining;
      });

      setCountdowns(newCountdowns);
    };

    updateCountdowns();
    const interval = setInterval(updateCountdowns, 1000);
    return () => clearInterval(interval);
  }, [activeTrades]);

  // Format countdown as MM:SS
  const formatCountdown = (seconds) => {
    if (seconds === undefined || seconds <= 0) return "00:00";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  // Load trades with auto-refresh every 10 seconds
  useEffect(() => {
    if (!userId) return;
    loadTrades();
    const intervalId = setInterval(loadTrades, 10000);
    return () => clearInterval(intervalId);
  }, [userId, loadTrades]);

  const [direction, setDirection] = useState("up");
  const directionLabel = direction === "up" ? "Up" : "Down";
  const { openConnectModal } = useConnectModal();
  const rate = getReturnPercentage(timeframe);
  const expectedReturn = isAmountValid ? parsedAmount * rate / 100 : 0;
  // The server prices the order independently of the historical chart feed.
  const chartReady = !!price && !chartError && !loading;
  const records = tradesTab === "active" ? activeTrades : completedTrades;
  const pair = symbol + "/USDT";
  const recordList = (
    <>
      {!records.length ? <p>No Records Found</p> : records.map(trade => (
        <div key={trade.id} className={styles.record}>
          <strong>{trade.coin}</strong>
          <span className={trade.type === "UP" ? styles.up : styles.down}>{trade.type}</span>
          <span>${trade.amount}</span>
          <span>{trade.status === "PENDING" ? formatCountdown(countdowns[trade.id]) : trade.status}</span>
          {trade.status !== "PENDING" && <small>Entry ${formatPrice(trade.priceOpen)}</small>}
          {trade.pnl != null && <strong className={trade.pnl >= 0 ? styles.up : styles.down}>
            {trade.pnl >= 0 ? "+" : "−"}${Math.abs(trade.pnl).toFixed(2)}
          </strong>}
        </div>
      ))}
    </>
  );
  const chart = (
    <section className={styles.chart} id="chart" aria-label={embedded ? pair + " candlestick chart" : "Candlestick chart"}>
      <div className={styles.intervals}>
        {intervals.map(i => <button key={i} onClick={() => setIntervalState(i)} aria-pressed={interval === i}>{i.toUpperCase()}</button>)}
      </div>
      <div className={styles.averages}>
        {[5,10,20].map(period => (
          <span key={period}>MA{period} {series.length >= period && !loading && !chartError
            ? formatPrice(series.slice(-period).reduce((sum, point) => sum + point.y[3], 0) / period) : "—"}</span>
        ))}
      </div>
      {loading ? <p>Loading chart…</p> : chartError ? (
        <p>{chartError} <button className={styles.retry} onClick={retryChart}>Retry</button></p>
      ) : <Chart key={symbol + interval} options={options} series={[{data:series.slice(-32)}]} type="candlestick" height={300} />}
      {chartReady && <small>{historyStatus} · {pair} · {interval} candles · Last {formatPrice(price)}</small>}
    </section>
  );
  const Container = embedded ? "div" : "main";

  return (
    <Container className={embedded ? styles.container + " " + styles.embedded : styles.container}>
      {!embedded && <div className={styles.modes}><b>Option</b></div>}
      <header className={styles.tools}>
        {embedded ? <h2 className={styles.pairHeading}>{pair}</h2> : (
          <Link href="/market/" aria-label="Back to market to select trading pair">
            <svg viewBox="0 0 24 24"><path d="M20 12H4m8-8-8 8 8 8"/></svg>
            <h1><small className={styles.mobileMode}>Option</small>{pair}</h1>
          </Link>
        )}
        <Change symbol={symbol} />
        <Favourite symbol={symbol} userId={userId} />
        {!embedded && <a href="#chart" aria-label="Candlestick chart"><svg viewBox="0 0 24 24"><path d="M7 2v4m0 10v6m10-20v8m0 8v4"/><rect x="4" y="6" width="6" height="10" rx="2"/><rect x="14" y="10" width="6" height="8" rx="2"/></svg></a>}
        {!embedded && <a href="#records" aria-label="Trade records"><svg viewBox="0 0 24 24"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 15h7m-7 5h7"/></svg></a>}
      </header>
      <div className={styles.desk}>
        <section className={styles.ticket} aria-label="Option order">
          <div className={styles.directions}>
            {["up","down"].map(side => (
              <button key={side} aria-pressed={direction === side} onClick={() => setDirection(side)}>
                {side === "up" ? "Up" : "Down"}
              </button>
            ))}
          </div>
          <div className={styles.field}>Open Position Now</div>
          <select aria-label="Duration" value={timeframe} onChange={e => setTimeframe(Number(e.target.value))}>
            {durations.map(d => <option key={d.seconds} value={d.seconds}>{d.label} · {getReturnPercentage(d.seconds)}% return</option>)}
          </select>
          <div className={styles.field}>{directionLabel} · {rate}% profit if won</div>
          <div className={styles.field}><span className={styles.currency}>$</span> USD</div>
          <label className={styles.amount}>
            <input aria-label="Trade amount in USD" aria-invalid={exceedsBalance} maxLength={16} placeholder="Total" inputMode="decimal" value={amountInput}
              onChange={event => handleAmountInputChange(event.target.value)} />
            USD
          </label>
          <section className={styles.balance} aria-label="Trade summary">
            <div className={styles.summaryRow}>
              <span>{availableBalance === null && portfolioValue !== null ? "Wallet value" : "Available"}</span>
              <strong>{!walletAddress ? "—" : portfolioValue === null ? (loadingBalance ? "Loading…" : "Unavailable")
                : portfolioValue.toLocaleString("en-US", { style: "currency", currency: "USD" })}</strong>
            </div>
            <div className={styles.summaryRow} aria-live="polite">
              <span>Expected Profit</span>
              <strong>{expectedReturn.toLocaleString("en-US", { style: "currency", currency: "USD" })}</strong>
            </div>
            {walletAddress && availableBalance === null && !loadingBalance && (
              <button className={styles.retry} onClick={retryBalance}>Retry trading balance</button>
            )}
            {exceedsBalance && <small role="alert" className={styles.down}>Amount exceeds available balance</small>}
            <button className={styles.buy} data-side={direction}
              aria-busy={submitting}
              disabled={walletAddress ? !withinBalance || submitting : !openConnectModal}
              onClick={() => walletAddress ? handleTradeClick(direction) : openConnectModal?.()}>
              {walletAddress ? directionLabel : "Connect Wallet"}
            </button>
            {submitting && <small role="status">Submitting order…</small>}
          </section>
        </section>
        <OrderBook key={symbol} symbol={symbol} />
      </div>
      {embedded ? (
        <div className={styles.dropdowns}>
          <details className={styles.dropdown}>
            <summary>Trade records <small>Active and completed</small></summary>
            <div className={styles.dropdownBody}>
              <select aria-label="Trade status" value={tradesTab} onChange={event => setTradesTab(event.target.value)}>
                <option value="active">Active</option>
                <option value="history">Completed</option>
              </select>
              <div className={styles.recordList}>{recordList}</div>
            </div>
          </details>
          <section className={styles.dropdown}>
            <button type="button" className={styles.dropdownToggle} aria-expanded={assetsOpen}
              aria-controls="trade-option-assets" onClick={() => setAssetsOpen(open => !open)}>
              Cryptocurrencies <small>{pair}</small>
            </button>
            <div id="trade-option-assets" hidden={!assetsOpen}>
              {assetsOpen && <MarketList title="Cryptocurrencies" limit={tradeAssets.length} compact picker={{
                assets: tradeAssets,
                expandedSymbol,
                chart,
                disabled: submitting,
                onSelect: (nextSymbol) => {
                  setSelectedSymbol(nextSymbol);
                  setExpandedSymbol(current => current === nextSymbol ? null : nextSymbol);
                },
              }} />}
            </div>
          </section>
        </div>
      ) : (
        <>
          <section id="records" className={styles.records}>
            <div className={styles.tabs}>
          <button aria-pressed={tradesTab === "active"} onClick={() => setTradesTab("active")}>Active</button>
          <button aria-pressed={tradesTab === "history"} onClick={() => setTradesTab("history")}>Completed</button>
        </div>
            {recordList}
          </section>
          {chart}
        </>
      )}
      {showConfirmModal && (
        <div className={styles.overlay} onClick={cancelReview}>
          <section role="dialog" aria-modal="true" aria-label="Confirm trade" onClick={e => e.stopPropagation()}>
            <h2>{pair} <span className={pendingDirection === "up" ? styles.up : styles.down}>{pendingDirection.toUpperCase()}</span></h2>
            <dl className={styles.review}>
              <dt>Live price · USDT</dt><dd>{chartReady ? formatPrice(price) : "Unavailable"}</dd>
              <dt>Amount · USD</dt><dd>{usd.format(parsedAmount)}</dd>
              <dt>Duration</dt><dd>{timeframe}s</dd>
              <dt>Profit if won · {rate}%</dt><dd className={styles.up}>+{usd.format(expectedReturn)}</dd>
              <dt>Amount at risk</dt><dd className={styles.down}>−{usd.format(parsedAmount)}</dd>
            </dl>
            <p className={styles.disclosure}>The price is for reference. An admin decides whether this trade wins or loses.</p>
            {!withinBalance && <p role="alert">Your balance changed. Check the trade amount.</p>}
            {!authorizing && walletError && <p role="alert" className={styles.down}>{walletError}</p>}
            {!authenticated && !walletError && !verification?.error && (
              <p className={styles.disclosure} role="status">
                {authorizing
                  ? "Open your wallet and approve the sign-in request."
                  : "Verify your wallet before confirming this order."}
              </p>
            )}
            {!authenticated && verification?.error && (
              <p role="alert" className={styles.down}>{verification.error}</p>
            )}
            <div>
              <button autoFocus onClick={cancelReview}>Cancel</button>
              <button className={styles.buy} data-side={pendingDirection}
                disabled={!withinBalance || submitting || authorizing || (!authenticated && !verification)}
                aria-busy={authorizing || (!authenticated && !verification)}
                onClick={!authenticated && verification?.error
                  ? () => setVerificationAttempt(value => value + 1)
                  : confirmTrade}>
                {authorizing ? "Verifying…"
                  : authenticated ? "Confirm " + pendingDirection.toUpperCase()
                  : verification?.error ? "Retry verification"
                  : verification ? "Verify wallet" : "Preparing verification…"}
              </button>
            </div>
          </section>
        </div>
      )}
    </Container>
  );
}
