import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

export default function Favourite({ symbol, userId }) {
  const [saving, setSaving] = useState(false);
  const { data, refetch } = useQuery({
    queryKey: ["market-star", symbol, userId],
    retry: 1,
    queryFn: async () => {
      const res = await fetch("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1&sparkline=true");
      const coin = (await res.json()).find(c => c.symbol.toUpperCase() === symbol);
      if (!coin) throw new Error("Unknown symbol");
      if (!userId) {
        const ids = JSON.parse(localStorage.getItem("marketFavourites") || "[]");
        return { coin, selected: ids.includes(coin.id) };
      }
      const list = await fetch("/api/wishlist?userId=" + encodeURIComponent(userId));
      return { coin, selected: (await list.json()).wishlist.some(item => item.id === coin.id) };
    },
  });
  async function toggle() {
    setSaving(true);
    try {
      const { coin, selected } = data;
      if (userId) {
        const res = await fetch("/api/wishlist", {
          method: selected ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(selected ? { userId, cryptoId: coin.id } : {
            userId, cryptoData: { id: coin.id, name: coin.name, image: coin.image, symbol, price: coin.current_price },
          }),
        });
        if (!res.ok) throw new Error();
      } else {
        const ids = new Set(JSON.parse(localStorage.getItem("marketFavourites") || "[]"));
        if (selected) ids.delete(coin.id);
        else ids.add(coin.id);
        localStorage.setItem("marketFavourites", JSON.stringify([...ids]));
      }
      await refetch();
    } catch {
      alert("Could not update favourites.");
    } finally { setSaving(false); }
  }
  return (
    <button aria-label={"Favourite " + symbol} aria-pressed={!!data?.selected}
      disabled={!data || saving} onClick={toggle}>
      <svg viewBox="0 0 24 24">
        <path fill={data?.selected ? "#ffcb48" : "none"} d="m12 2 3.2 6.4 7 1-5.1 5 1.2 7-6.3-3.3-6.3 3.3 1.2-7-5.1-5 7-1Z" />
      </svg>
    </button>
  );
}
