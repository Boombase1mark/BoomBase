"use client";

import Link from "next/link";
import BrandLink from "./BrandLink";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import LiveCandleChart from "./LiveCandleChart";
import styles from "./LandingPageContent.module.css";

export default function LandingPageContent() {
  return (
    <main className={styles.home}>
      <header className={styles.header}>
        <BrandLink className={styles.brand} />
        <a href="#platform" className={styles.headerLink}>Platform</a>
        <ConnectButton showBalance={false} chainStatus="icon" />
      </header>

      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Decentralized trading</p>
          <h1 id="hero-title">Crypto markets.<br /><em>Your wallet.</em></h1>
          <p className={styles.description}>
            Follow crypto markets, explore trading strategies, and manage your
            portfolio from one place.
          </p>
          <div className={styles.action}>
            <Link href="/market" className={styles.button}>
              Browse markets <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>

        <LiveCandleChart symbol="BTC" />
      </section>

      <section id="platform" className={styles.platform} aria-label="Platform features">
        <article><h2>Market tracking</h2><p>Follow prices across major crypto assets.</p></article>
        <article><h2>Trading strategies</h2><p>Explore AI-assisted strategies in the trading dashboard.</p></article>
        <article><h2>Portfolio overview</h2><p>See your holdings and activity in one place.</p></article>
      </section>
    </main>
  );
}
