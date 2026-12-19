"use client";

import { ethers } from "ethers";
import styles from "./account.module.css";

export function AccountBanner({ title, description, balance }) {
  const { walletAddress, available, portfolioValue, loadingBalance } = balance;
  return (
    <header className={styles.banner}>
      <div>
        <h1>{title}</h1>
        <p>{walletAddress ? "ID " + ethers.id(walletAddress.toLowerCase()).slice(2, 10).toUpperCase() : description}</p>
      </div>
      {walletAddress && (
        <div className={styles.balance}>
          <span>{available === null ? "Wallet value" : "Available balance"}</span>
          <strong>{portfolioValue === null ? (loadingBalance ? "Loading…" : "Unavailable")
            : portfolioValue.toLocaleString("en-US", {style: "currency", currency: "USD"})}</strong>
        </div>
      )}
    </header>
  );
}
