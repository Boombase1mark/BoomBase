"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePortfolioBalance } from "@/hooks/usePortfolioBalance";
import { AccountBanner } from "../AccountBanner";
import ui from "../account.module.css";
import styles from "./settings.module.css";

const tabs = [
  ["profile", "Profile", "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a8 5 0 0 1 16 0v2"],
  ["security", "Security", "M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6zM8 12l3 3 5-6"],
  ["trading", "Trading", "M3 3v18h18M6 15l5-5 4 3 6-8M16 5h5v5"],
  ["appearance", "Appearance", "M3 4h18v13H3zM12 17v4M8 21h8"],
  ["notifications", "Notifications", "M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20a2 2 0 0 0 4 0"],
  ["transactions", "Transactions", "M3 7h18l-4-4M21 17H3l4 4"],
];

const fields = {
  profile: [
    ["username", "Username", ""], ["name", "Display name", ""],
    ["email", "Email", "", "email"], ["btcAddress", "BTC address", ""],
    ["timezone", "Time zone", "UTC", ["UTC", "EST", "PST", "GMT"]],
    ["language", "Language", "English", ["English", "Spanish", "French", "German"]],
    ["currency", "Currency", "USD", ["USD", "EUR", "GBP", "JPY"]],
  ],
  security: [
    ["twoFactorEnabled", "Two-factor authentication", false],
    ["autoLogout", "Log out after inactivity", true],
    ["sessionTimeout", "Session timeout (minutes)", 30, "number", 5, 120],
  ],
  trading: [
    ["defaultRiskLevel", "Default risk level", "medium", ["low", "medium", "high"]],
    ["maxTradeAmount", "Maximum trade amount ($)", 1000, "number", 10, 100000],
    ["autoConfirmTrades", "Auto-confirm trades", false],
    ["stopLossEnabled", "Stop loss", true],
    ["takeProfitEnabled", "Take profit", true],
  ],
  appearance: [
    ["theme", "Theme", "dark", ["dark", "light", "auto"]],
    ["refreshInterval", "Refresh interval (seconds)", 30, "number", 5, 300],
    ["compactMode", "Compact mode", false],
    ["showBalances", "Show balances", true],
    ["showCharts", "Show charts", true],
  ],
  notifications: [
    ["emailNotifications", "Email notifications", true],
    ["pushNotifications", "Push notifications", true],
    ["priceAlerts", "Price alerts", true],
    ["tradeConfirmations", "Trade confirmations", true],
    ["marketUpdates", "Market updates", true],
  ],
};

function defaults(account) {
  const values = Object.fromEntries(Object.entries(fields).map(([group, entries]) =>
    [group, Object.fromEntries(entries.map(([key,, value]) => [key, value]))]));
  Object.assign(values.profile, {
    username: account?.username || account?.displayUsername || "",
    name: account?.name || "",
    email: account?.email || "",
    btcAddress: account?.btcAddress || "",
  });
  return values;
}

function Transactions({ userId }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["settings-history", userId],
    enabled: !!userId,
    retry: false,
    queryFn: async ({ signal }) => {
      const [withdraw, deposit] = await Promise.all(["withdraw", "deposits"].map(async path => {
        const res = await fetch("/api/" + path + "/list/", { signal, cache: "no-store" });
        if (!res.ok) throw new Error("Unable to load transactions");
        return res.json();
      }));
      return { Withdrawals: withdraw.withdrawRequests, Deposits: deposit.deposits };
    },
  });
  if (!userId) return <p className={ui.muted}>Sign in with your wallet to view transaction history.</p>;
  if (isLoading) return <p role="status">Loading transactions…</p>;
  if (isError) return <button className={ui.secondary} onClick={() => refetch()}>Retry loading transactions</button>;
  return Object.entries(data).map(([title, rows]) => (
    <section key={title} className={styles.history}>
      <h3>{title} ({rows.length})</h3>
      {!rows.length && <p className={ui.muted}>No {title.toLowerCase()} yet.</p>}
      {rows.map(row => (
        <article key={row.id}>
          <div><strong>{row.token ? row.amount + " " + row.token : "$" + row.amount.toFixed(2)}</strong>
            <span>{row.status}</span></div>
          <time>{new Date(row.createdAt).toLocaleString()}</time>
          {row.toAddress && <p>To {row.toAddress}</p>}
          {(row.txHash || row.transactionHash) && <p>Transaction {row.txHash || row.transactionHash}</p>}
          {row.usdValue != null && <p>Value ${Number(row.usdValue).toFixed(2)}</p>}
          {row.adminNotes && <p>{row.adminNotes}</p>}
        </article>
      ))}
    </section>
  ));
}

function Preferences({ account, authenticated, walletAddress, balances, refreshBalance, loadingBalance, retryBalance }) {
  const [active, setActive] = useState("profile");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const storageKey = "walletbase.preferences." + account?.id;
  const [settings, setSettings] = useState(() => {
    const initial = defaults(account);
    if (account) {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
        for (const key of Object.keys(initial)) Object.assign(initial[key], saved[key]);
      } catch { /* Storage is optional. */ }
    }
    return initial;
  });
  const title = tabs.find(([key]) => key === active)[1];
  const update = (key, value) => {
    setMessage("");
    setSettings(prev => ({ ...prev, [active]: { ...prev[active], [key]: value } }));
  };

  async function save(event) {
    event.preventDefault();
    if (!account || saving) return;
    setSaving(true);
    try {
      if (settings.profile.btcAddress !== (account.btcAddress || "")) {
        const response = await fetch("/api/users/", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: account.id, btcAddress: settings.profile.btcAddress }),
        });
        if (!response.ok || !(await response.json()).success) throw new Error();
        await refreshBalance();
      }
      const { btcAddress, ...profile } = settings.profile;
      localStorage.setItem(storageKey, JSON.stringify({ ...settings, profile }));
      setMessage("Preferences saved.");
    } catch { setMessage("Could not save all preferences. Please try again."); }
    finally { setSaving(false); }
  }

  function exportData() {
    const payload = { settings, walletAddress, balances, exportDate: new Date().toISOString() };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    a.download = "BOOMBASE-settings.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className={styles.layout}>
      <nav className={ui.panel + " " + styles.menu} aria-label="Settings sections">
        {tabs.map(([key, label, icon]) => (
          <button key={key} aria-pressed={key === active} onClick={() => { setActive(key); setMessage(""); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>{label}
          </button>
        ))}
      </nav>
      <section className={ui.panel + " " + styles.content} aria-labelledby="section-title">
        <h2 id="section-title">{active === "transactions" ? "Transaction history" : title}</h2>
        {active === "transactions" ? <Transactions userId={authenticated?.id} /> : (
          <form onSubmit={save}>
            <div className={styles.fields}>
              {active === "profile" && <label className={styles.full}>Wallet address
                <textarea className={styles.walletAddress} rows={walletAddress ? 2 : 1} readOnly value={walletAddress || "Not connected"} onFocus={e => e.target.select()} />
              </label>}
              {fields[active].map(([key, label, initial, type, min, max]) => {
                const value = settings[active][key];
                if (typeof initial === "boolean") return (
                  <label key={key} className={styles.toggle}>{label}
                    <input type="checkbox" role="switch" checked={value} onChange={e => update(key, e.target.checked)} />
                  </label>
                );
                return (
                  <label key={key}>{label}
                    {Array.isArray(type) ? (
                      <select value={value} onChange={e => update(key, e.target.value)}>
                        {type.map(option => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}
                      </select>
                    ) : <input type={type || "text"} value={value} placeholder={key === "btcAddress" ? "bc1…" : label}
                      min={min} max={max} onChange={e => update(key, type === "number" && e.target.value ? e.target.valueAsNumber : e.target.value)} />}
                  </label>
                );
              })}
            </div>
            <p className={ui.muted}>
              {active === "profile" ? "Your BTC address saves to your account. Other preferences stay in this browser."
                : "These preferences stay in this browser. They do not change account security, execute trades or enable services."}
            </p>
            {account ? (
              <div className={styles.actions}>
                <button className={ui.primary} disabled={saving}>{saving ? "Saving…" : "Save Settings"}</button>
                <button type="button" className={ui.secondary} onClick={exportData}>Export Data</button>
                <button type="button" className={styles.reset} disabled={saving} onClick={() => {
                  if (confirm("Reset preferences for all sections? Your saved BTC address will be kept.")) {
                    setSettings(defaults(account));
                    setMessage("Defaults restored. Save to keep them.");
                  }
                }}>Reset to default</button>
              </div>
            ) : !walletAddress ? <p className={ui.muted}>Connect your wallet to save settings.</p>
              : loadingBalance ? <p role="status">Loading account…</p>
              : <button className={ui.secondary} type="button" onClick={retryBalance}>Retry loading account</button>}
            {message && <p role="status">{message}</p>}
          </form>
        )}
      </section>
    </div>
  );
}

export default function SettingsPage() {
  const balance = usePortfolioBalance({ loadTokens: true });
  return (
    <main className={ui.page}>
      <AccountBanner title="Settings" description="Manage your account and preferences." balance={balance} />
      <Preferences key={balance.account?.id || "guest"} {...balance} />
    </main>
  );
}
