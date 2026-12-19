import MarketList from "./MarketList";
import styles from "./market.module.css";

export default function MarketPage() {
  return (
    <main className={styles.container}>
      <div className={styles.content}>
        <h1 className={styles.pageHeader}>Market Analysis</h1>
        <MarketList title="Crypto" limit={50} />
      </div>
    </main>
  );
}