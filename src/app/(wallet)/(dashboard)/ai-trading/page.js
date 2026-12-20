"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { usePortfolioBalance } from "@/hooks/usePortfolioBalance";
import { AccountBanner } from "../AccountBanner";
import TradeWorkspace from "../trade/TradeWorkspace";
import ui from "../account.module.css";
import styles from "./ai-trading.module.css";

const plans = [
  { name: "Conservative Growth", risk: "Low", target: "5–15%", min: 100, max: 10000,
    description: "Focuses on stablecoins and established cryptocurrencies." },
  { name: "Balanced Portfolio", risk: "Medium", target: "15–30%", min: 500, max: 50000,
    description: "Spreads investments across a mix of crypto assets." },
  { name: "Aggressive Growth", risk: "High", target: "30–60%", min: 1000, max: 100000,
    description: "Uses active trading to target larger price movements." },
];

const examples = [
  { symbol: "BTC", name: "Bitcoin", up: true, confidence: 85 },
  { symbol: "ETH", name: "Ethereum", up: false, confidence: 72 },
  { symbol: "SOL", name: "Solana", up: true, confidence: 78 },
];

const usd = (value, digits = 0) => value.toLocaleString("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits,
});

async function loadExamples({ signal }) {
  const pairs = examples.map(item => item.symbol + "USDT");
  const res = await fetch("https://data-api.binance.vision/api/v3/ticker/price?symbols=" +
    encodeURIComponent(JSON.stringify(pairs)), { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
  if (!res.ok) throw new Error("Price feed unavailable");
  const rows = await res.json();
  return examples.map((item, index) => {
    const price = Number(rows.find(row => row.symbol === pairs[index])?.price);
    const move = item.up ? 0.02 + Math.random() * 0.05 : -0.01 - Math.random() * 0.03;
    return { ...item, price, target: price * (1 + move) };
  });
}

export default function AITradingPage() {
  const balance = usePortfolioBalance();
  const [view, setView] = useState("options");
  const [customPlans, setCustomPlans] = useState([]);
  const manager = useRef(null);
  const create = useRef(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["ai-examples"], queryFn: loadExamples, refetchInterval: 30000, retry: 1,
    enabled: view === "plans",
  });

  function addPlan(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setCustomPlans(prev => [...prev, {
      name: fields.name.trim(), risk: fields.risk, amount: Number(fields.amount),
      target: fields.target ? fields.target + "%" : "—",
      description: fields.loss ? "Stop loss at " + fields.loss + "%" : "Custom strategy",
    }]);
    form.reset();
    create.current.close();
  }

  return (
    <main className={ui.page}>
      <AccountBanner title="AI Trading" description="Explore trading plans and trade options." balance={balance} />
      <nav className={styles.views} aria-label="Trading views">
        <button type="button" aria-pressed={view === "options"} onClick={() => setView("options")}>Trade Options</button>
        <button type="button" aria-pressed={view === "plans"} onClick={() => setView("plans")}>Trading Plans</button>
      </nav>
      {view === "options" && <TradeWorkspace embedded />}
      <section className={styles.plansView} hidden={view !== "plans"} aria-label="Trading plans and predictions">
        <section aria-labelledby="plans">
          <div className={styles.heading}>
            <h2 id="plans">Trading plans</h2>
            {balance.walletAddress && <button className={ui.secondary} onClick={() => create.current.showModal()}>+ Create Strategy</button>}
          </div>
          <div className={styles.grid}>
            {[...plans, ...customPlans].map((plan, index) => (
              <article key={index} className={ui.panel + " " + styles.card}>
                <div className={styles.title}>
                  <h3>{plan.name}</h3>
                  <span className={styles.risk} data-risk={plan.risk}>{plan.risk} risk</span>
                </div>
                <p className={ui.muted}>{plan.description}</p>
                <dl>
                  <div><dt>Target return</dt><dd>{plan.target}</dd></div>
                  <div><dt>Investment</dt><dd>{plan.amount ? usd(plan.amount, 2) : usd(plan.min) + " – " + usd(plan.max)}</dd></div>
                </dl>
                <button className={ui.primary} aria-haspopup="dialog" onClick={() => manager.current.showModal()}>Activate</button>
              </article>
            ))}
          </div>
          <p className={ui.muted + " " + styles.note}>Returns are illustrative. Activation requires manager approval.</p>
        </section>
        <section className={ui.panel} aria-labelledby="forecasts">
          <div className={styles.heading}>
            <h2 id="forecasts">AI Market Predictions</h2>
            <span className={styles.tag}>Simulation · 24h</span>
          </div>
          <div className={styles.table}>
            <div className={styles.row}><span>Asset</span><span>Price</span><span>Target</span><span>Confidence</span><span /></div>
            {(data ?? examples).map(item => (
              <Link className={styles.row} key={item.symbol} href={"/trade/?symbol=" + item.symbol} aria-label={"Trade " + item.symbol}>
                <strong>{item.symbol}<small>{item.name}</small></strong>
                <span>{item.price ? usd(item.price, 2) : "—"}</span>
                <span className={item.up ? styles.up : styles.down}>{item.target ? (item.up ? "↗ " : "↘ ") + usd(item.target, 2) : "—"}</span>
                <span>{item.confidence}%</span><b><span>Trade </span>›</b>
              </Link>
            ))}
          </div>
          <p className={ui.muted + " " + styles.note}>
            {isLoading ? "Loading prices…" : isError ? <button className={styles.retry} onClick={() => refetch()}>Prices unavailable · Retry</button>
              : "Prices in USDT. Targets and confidence scores are simulated."}
          </p>
        </section>
      </section>
      <dialog className={styles.dialog} aria-labelledby="manager-message" ref={manager}>
        <form method="dialog">
          <h2 id="manager-message">Connect to your Manager to Proceed ahead with this</h2>
          <button className={ui.primary} autoFocus>OK</button>
        </form>
      </dialog>
      <dialog className={styles.dialog} ref={create} aria-labelledby="create-title">
        <form onSubmit={addPlan}>
          <h2 id="create-title">Create Strategy</h2>
          <p className={ui.muted}>Custom plans are kept until you leave this page.</p>
          <label>Strategy name<input name="name" required maxLength={48} pattern=".*\S.*" /></label>
          <label>Risk level<select name="risk" defaultValue="Medium"><option>Low</option><option>Medium</option><option>High</option></select></label>
          <label>Investment amount ($)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
          <label>Target profit (%)<input name="target" type="number" min="0" step="0.01" /></label>
          <label>Stop loss (%)<input name="loss" type="number" min="0" max="100" step="0.01" /></label>
          <div className={styles.actions}>
            <button type="button" className={ui.secondary} onClick={() => create.current.close()}>Cancel</button>
            <button className={ui.primary}>Create Strategy</button>
          </div>
        </form>
      </dialog>
    </main>
  );
}
