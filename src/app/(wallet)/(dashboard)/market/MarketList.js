"use client";

import { Fragment, useState, useEffect } from "react";
import Link from "next/link";
import { useUser } from "@/contexts/UserContext";
import styles from "./market.module.css";
import { rankCoins } from "./rankings";

const sections = {
  Favourites: null,
  All: null,
  Hot: "Largest price increases in 24h (%)",
  Gainer: "Largest market cap gains in 24h (USD)",
  Loser: "Largest market cap losses in 24h (USD)",
};

export default function MarketList({ limit, title, compact = false, picker }) {
  const { userId } = useUser();
  const pickerAssets = picker?.assets;
  const [cryptoData, setCryptoData] = useState([]);
  const [section, setSection] = useState("All");
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(null);
  const [guestStars, setGuestStars] = useState([]);
  const showCapChange = section === "Gainer" || section === "Loser";
  const [isLoading, setIsLoading] = useState(true);
  const [wishlist, setWishlist] = useState([]);
  const [showWishlistModal, setShowWishlistModal] = useState(false);
  const [selectedCrypto, setSelectedCrypto] = useState(null);
  const [wishlistNote, setWishlistNote] = useState("");
  useEffect(() => {
    if (compact) return;
    try {
      const ids = JSON.parse(localStorage.getItem("marketFavourites"));
      if (Array.isArray(ids)) setGuestStars(ids);
    } catch { /* Local storage is optional. */ }
  }, [compact]);

  useEffect(() => {
    let active = true;
    const fetchCryptoData = async () => {
      setIsLoading(true);
      setLoadFailed(false);
      try {
        const url = new URL("https://api.coingecko.com/api/v3/coins/markets");
        url.search = new URLSearchParams({
          vs_currency: "usd", order: "market_cap_desc", per_page: String(limit),
          page: "1", sparkline: "true",
          ...(pickerAssets && { ids: pickerAssets.map(coin => coin.id).join(",") }),
        });
        const response = await fetch(url, pickerAssets ? { signal: AbortSignal.timeout(8000) } : undefined);
        if (!response.ok) throw new Error(`Market request failed (${response.status})`);
        const data = await response.json();

        const formattedData = data.map((coin) => ({
          id: coin.id,
          symbol: coin.symbol.toUpperCase(),
          name: coin.name,
          price: coin.current_price,
          priceChange: coin.price_change_percentage_24h,
          priceChangeAmount: coin.price_change_24h,
          volume: coin.total_volume,
          marketCap: coin.market_cap,
          marketCapChange: coin.market_cap_change_24h,
          image: coin.image,
          sparkline: coin.sparkline_in_7d?.price || [],
          ath: coin.ath,
          athChangePercentage: coin.ath_change_percentage,
          atl: coin.atl,
          atlChangePercentage: coin.atl_change_percentage,
        }));

        if (active) setCryptoData(formattedData);
      } catch (error) {
        if (!active) return;
        console.error("Failed to fetch crypto data:", error);
        setLoadFailed(true);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    fetchCryptoData();
    return () => { active = false; };
  }, [refreshCount, limit, pickerAssets]);

  // Load wishlist from backend API
  useEffect(() => {
    const fetchWishlist = async () => {
      if (compact || !userId) return;

      try {
        const response = await fetch(`/api/wishlist?userId=${userId}`);
        if (response.ok) {
          const data = await response.json();
          setWishlist(data.wishlist || []);
        }
      } catch (error) {
        console.error("Failed to fetch wishlist:", error);
      }
    };

    fetchWishlist();
  }, [compact, userId]);

  const addToWishlist = async (crypto) => {
    if (!userId) {
      alert("Please connect your wallet to add items to wishlist");
      return;
    }

    try {
      const response = await fetch("/api/wishlist", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId,
          cryptoData: crypto,
          note: wishlistNote,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setWishlist(data.wishlist);
        setWishlistNote("");
        setShowWishlistModal(false);
        setSelectedCrypto(null);
      } else {
        const errorData = await response.json();
        alert(errorData.error || "Failed to add to wishlist");
      }
    } catch (error) {
      console.error("Error adding to wishlist:", error);
      alert("Failed to add to wishlist. Please try again.");
    }
  };

  const removeFromWishlist = async (cryptoId) => {
    try {
      const response = await fetch("/api/wishlist", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId,
          cryptoId,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setWishlist(data.wishlist);
      } else {
        const errorData = await response.json();
        alert(errorData.error || "Failed to remove from wishlist");
      }
    } catch (error) {
      console.error("Error removing from wishlist:", error);
      alert("Failed to remove from wishlist. Please try again.");
    }
  };

  const favourites = new Set(userId ? wishlist.map((item) => item.id) : guestStars);
  const toggleFavourite = (coin) => {
    if (!userId) {
      const ids = favourites.has(coin.id)
        ? guestStars.filter((id) => id !== coin.id)
        : [...guestStars, coin.id];
      setGuestStars(ids);
      try { localStorage.setItem("marketFavourites", JSON.stringify(ids)); }
      catch { /* Keep session favourites when storage is unavailable. */ }
    } else if (favourites.has(coin.id)) {
      removeFromWishlist(coin.id);
    } else {
      setSelectedCrypto(coin);
      setShowWishlistModal(true);
    }
  };

  const term = query.trim().toLowerCase();
  const coins = cryptoData.length ? cryptoData : pickerAssets ?? [];
  const matches = coins.filter((coin) =>
    (section !== "Favourites" || favourites.has(coin.id)) &&
    (coin.symbol + "/USD " + coin.name).toLowerCase().includes(term)
  );
  const visibleCoins = rankCoins(matches, section);
  if (sort) {
    const { field, direction } = sort;
    visibleCoins.sort((a, b) => {
      if (a[field] == null || b[field] == null) return Number(a[field] == null) - Number(b[field] == null);
      const diff = field === "symbol" ? a.symbol.localeCompare(b.symbol) : a[field] - b[field];
      return direction === "ascending" ? diff : -diff;
    });
  }

  const sortHeader = (field, title) => {
    const direction = sort?.field === field ? sort.direction : "none";
    const first = field === "symbol" ? "ascending" : "descending";
    const next = direction === "none" ? first : first === direction
      ? (first === "ascending" ? "descending" : "ascending") : null;
    return (
      <th scope="col" aria-sort={direction}>
        <button onClick={() => setSort(next && { field, direction: next })}>
          {title} <span aria-hidden="true">{direction === "none" ? "↕" : direction === "ascending" ? "↑" : "↓"}</span>
        </button>
      </th>
    );
  };

  const formatVolume = (volume) => {
    if (!Number.isFinite(volume)) return "—";
    if (volume >= 1e9) return `$${(volume / 1e9).toFixed(1)}B`;
    if (volume >= 1e6) return `$${(volume / 1e6).toFixed(1)}M`;
    if (volume >= 1e3) return `$${(volume / 1e3).toFixed(1)}K`;
    return `$${volume.toFixed(0)}`;
  };

  const formatPrice = (price) => {
    if (!Number.isFinite(price)) return "—";
    if (price >= 1000)
      return `$${price.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    if (price >= 1) return `$${price.toFixed(2)}`;
    if (price >= 0.01) return `$${price.toFixed(4)}`;
    return `$${price.toFixed(6)}`;
  };

  const formatPriceChange = (change) => {
    if (!Number.isFinite(change)) return "—";
    const sign = change >= 0 ? "+" : "";
    return `${sign}${change.toFixed(2)}%`;
  };

  const formatPriceChangeAmount = (amount) => {
    if (!Number.isFinite(amount)) return null;
    if (Math.abs(amount) >= 1e9) return `$${(amount / 1e9).toFixed(1)}B`;
    if (Math.abs(amount) >= 1e6) return `$${(amount / 1e6).toFixed(1)}M`;
    if (Math.abs(amount) >= 1e3) return `$${(amount / 1e3).toFixed(1)}K`;
    return `$${Math.abs(amount).toFixed(2)}`;
  };

  return (
    <>
      <section className={picker ? styles.picker : styles.marketSection} aria-label={title}>
        {!picker && <div className={styles.marketHeader}>
          <h2>{title}</h2>
          {compact ? (
            <Link className={styles.seeAll} href="/market/">
              See All <span aria-hidden="true">→</span>
            </Link>
          ) : (
            <div className={styles.headerActions}>
              <div className={styles.searchTools}>
                <label className={styles.search}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
                  </svg>
                  <input type="search" aria-label="Search crypto" placeholder="Search crypto"
                    value={query} onChange={(event) => setQuery(event.target.value)} />
                </label>
                <button
                  type="button"
                  className={styles.refreshButton}
                  aria-label="Refresh"
                  title="Refresh market data"
                  onClick={() => setRefreshCount((count) => count + 1)}
                  disabled={isLoading}
                >
                  <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
                    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 11a8 8 0 1 0-2 6.3M20 5v6h-6" />
                  </svg>
                </button>
              </div>
              {userId && (
                <button
                  className={styles.wishlistButton}
                  onClick={() => { setSelectedCrypto(null); setShowWishlistModal(true); }}
                >
                  Wishlist ({wishlist.length})
                </button>
              )}
            </div>
          )}
        </div>}
        {!compact && (
          <>
            <div className={styles.filters} role="group" aria-label="Crypto rankings">
              {Object.keys(sections).map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={section === name}
                  onClick={() => { setSection(name); setSort(null); }}
                >
                  {name}
                </button>
              ))}
            </div>
            {sections[section] && <p className={styles.metric}>{sections[section]}</p>}
          </>
        )}

        {isLoading && !picker ? (
          <div className={styles.loading}>Loading market data...</div>
        ) : loadFailed && !picker ? (
          <div className={styles.loading} role="alert">Market data is temporarily unavailable.</div>
        ) : visibleCoins.length === 0 ? (
          <div className={styles.loading} role="status">{section === "Favourites" && !favourites.size
            ? "Select a star to add a favourite."
            : "No matching cryptocurrencies."}</div>
        ) : (
          <table className={styles.quotes} aria-label={section + " cryptocurrencies"}>
            <thead>
              <tr>
                {sortHeader("symbol", "Name")}
                <th scope="col">7Days</th>
                {sortHeader("price", "Last price")}
                {sortHeader("priceChange", "24h %")}
              </tr>
            </thead>
            <tbody>
              {visibleCoins.map((coin) => (
                <Fragment key={coin.id}>
                <tr>
                  <td>
                    <div className={styles.asset}>
                      {!compact && (
                        <button className={styles.star} aria-pressed={favourites.has(coin.id)}
                          aria-label={"Favourite " + coin.symbol} onClick={() => toggleFavourite(coin)}>
                          {favourites.has(coin.id) ? "★" : "☆"}
                        </button>
                      )}
                      <img src={coin.image} alt="" width="30" height="30" />
                      {picker ? (
                        <button type="button" className={styles.assetAction}
                          aria-label={"Show chart for " + coin.name}
                          aria-expanded={picker.expandedSymbol === coin.symbol}
                          disabled={picker.disabled} onClick={() => picker.onSelect(coin.symbol)}>
                          <strong>{coin.symbol}</strong><span>/USD</span>
                          <small>Vol {formatVolume(coin.volume)}</small>
                        </button>
                      ) : <Link prefetch={false} href={"/trade?symbol=" + encodeURIComponent(coin.symbol)}
                        aria-label={(userId ? "Trade " : "View chart for ") + coin.name}>
                        <strong>{coin.symbol}</strong><span>/USD</span>
                        <small>Vol {formatVolume(coin.volume)}</small>
                      </Link>}
                    </div>
                  </td>
                  <td><Trend prices={coin.sparkline} /></td>
                  <td>
                    {formatPrice(coin.price)}
                    {showCapChange && (
                      <small className={coin.marketCapChange > 0 ? styles.positive : styles.negative}>
                        Cap {coin.marketCapChange > 0 ? "+" : "−"}{formatPriceChangeAmount(Math.abs(coin.marketCapChange))}
                      </small>
                    )}
                  </td>
                  <td>
                    <span className={styles.badge} data-sign={Math.sign(coin.priceChange ?? 0)}>
                      {formatPriceChange(coin.priceChange)}
                    </span>
                  </td>
                </tr>
                {picker?.expandedSymbol === coin.symbol && (
                  <tr className={styles.expandedChart}><td colSpan={4}>{picker.chart}</td></tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Wishlist Modal */}
      {showWishlistModal && selectedCrypto && (
        <div
          className={styles.modalOverlay}
          onClick={() => setShowWishlistModal(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Add to Wishlist</h3>
              <button
                className={styles.modalClose}
                onClick={() => setShowWishlistModal(false)}
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.cryptoInfo}>
                <img
                  src={selectedCrypto.image}
                  alt={selectedCrypto.name}
                  className={styles.modalCryptoIcon}
                />
                <div>
                  <div className={styles.modalCryptoName}>
                    {selectedCrypto.name}
                  </div>
                  <div className={styles.modalCryptoPrice}>
                    {formatPrice(selectedCrypto.price)}
                  </div>
                  <div
                    className={`${styles.modalCryptoChange} ${
                      Number.isFinite(selectedCrypto.priceChange)
                        ? (selectedCrypto.priceChange >= 0 ? styles.positive : styles.negative)
                        : ""
                    }`}
                  >
                    {formatPriceChange(selectedCrypto.priceChange)}
                  </div>
                </div>
              </div>

              <div className={styles.inputGroup}>
                <label>Note (optional)</label>
                <textarea
                  value={wishlistNote}
                  onChange={(e) => setWishlistNote(e.target.value)}
                  placeholder="Add a note about this cryptocurrency..."
                  className={styles.modalTextarea}
                  rows="3"
                />
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.modalButtonSecondary}
                onClick={() => setShowWishlistModal(false)}
              >
                Cancel
              </button>
              <button
                className={styles.modalButtonPrimary}
                onClick={() => addToWishlist(selectedCrypto)}
              >
                Add to Wishlist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wishlist Display Modal */}
      {showWishlistModal && !selectedCrypto && (
        <div
          className={styles.modalOverlay}
          onClick={() => setShowWishlistModal(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>My Wishlist</h3>
              <button
                className={styles.modalClose}
                onClick={() => setShowWishlistModal(false)}
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              {wishlist.length === 0 ? (
                <div className={styles.emptyWishlist}>
                  <p>Your wishlist is empty</p>
                  <p>Add cryptocurrencies to track their prices and trends</p>
                </div>
              ) : (
                <div className={styles.wishlistItems}>
                  {wishlist.map((item) => (
                    <div key={item.id} className={styles.wishlistItem}>
                      <div className={styles.wishlistItemLeft}>
                        <img
                          src={item.image}
                          alt={item.name}
                          className={styles.wishlistIcon}
                        />
                        <div>
                          <div className={styles.wishlistSymbol}>
                            {item.symbol}
                          </div>
                          <div className={styles.wishlistName}>
                            {item.name}
                          </div>
                          {item.note && (
                            <div className={styles.wishlistNote}>
                              {item.note}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className={styles.wishlistItemRight}>
                        <div className={styles.wishlistPrice}>
                          {formatPrice(item.price)}
                        </div>
                        <button
                          className={styles.removeWishlistButton}
                          onClick={() => removeFromWishlist(item.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </>
  );
}

function Trend({ prices = [] }) {
  const values = prices.filter(Number.isFinite);
  if (values.length < 2) return "—";
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const path = values.map((value, index) => {
    const x = 100 * index / (values.length - 1);
    const y = range ? 30 - (value - min) * 28 / range : 16;
    return x.toFixed(2) + "," + y.toFixed(2);
  }).join(" ");
  return (
    <svg viewBox="0 0 100 34" className={styles.trend} aria-label="Seven-day price trend" role="img">
      <polygon points={"0,34 " + path + " 100,34"} fill="currentColor" opacity=".2" />
      <polyline points={path} stroke="currentColor" strokeWidth="1.5" fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
