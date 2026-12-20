"use client";

import { useSearchParams } from "next/navigation";
import TradeWorkspace from "./TradeWorkspace";

export default function TradePage() {
  const searchParams = useSearchParams();
  const symbol = (searchParams?.get("symbol") || "BTC").toUpperCase();

  return <TradeWorkspace initialSymbol={symbol} />;
}
