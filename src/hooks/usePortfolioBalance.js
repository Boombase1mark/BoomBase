"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { ethers } from "ethers";
import { useUser } from "@/contexts/UserContext";
import { getUSDTBalance, getUSDCBalance } from "@/lib/usdt-transactions";
import { accountForWallet, resolveBalance } from "@/lib/portfolio-balance";

export function usePortfolioBalance({ loadTokens = false } = {}) {
  const { address, isConnected, connector, chainId, chain } = useAccount();
  const walletAddress = isConnected ? address : undefined;
  const { backendUser, syncInProgress, refreshUserFromBackend, retryConnection, walletSession } = useUser();
  const cache = useQueryClient();
  const { session, verifyWallet, prepareSignIn, verifying, walletError } = walletSession;
  const account = accountForWallet(backendUser, walletAddress);
  const authenticated = session.isSuccess && account && session.data?.id === account.id ? account : null;
  const tokenKey = ["wallet-tokens", walletAddress, chainId];
  const needsWallet = !!walletAddress && loadTokens;
  const tokens = useQuery({
    queryKey: tokenKey,
    enabled: needsWallet,
    staleTime: 30000,
    refetchInterval: 60000,
    retry: false,
    queryFn: async () => {
      const source = await connector?.getProvider() ?? window.ethereum;
      if (!source) throw new Error("Wallet provider unavailable");
      const provider = new ethers.BrowserProvider(source);
      const [native, usdt, usdc] = await Promise.all([
        provider.getBalance(walletAddress),
        getUSDTBalance(walletAddress, provider),
        getUSDCBalance(walletAddress, provider),
      ]);
      return {
        [chain?.nativeCurrency.symbol ?? "ETH"]: ethers.formatEther(native), BTC: "0.00000000",
        USDT: usdt.toFixed(2), USDC: usdc.toFixed(2),
      };
    },
  });
  const prices = useQuery({
    queryKey: ["portfolio-usd-prices"],
    enabled: needsWallet && !!tokens.data && !account && !syncInProgress,
    staleTime: 300000,
    refetchInterval: 300000,
    retry: false,
    queryFn: async () => {
      const result = await (await fetch("/api/prices/")).json();
      if (!result.success) throw new Error("Prices unavailable");
      return result;
    },
  });
  let walletValue = null;
  if (tokens.data && !account && !syncInProgress) {
    walletValue = 0;
    for (const [symbol, quantity] of Object.entries(tokens.data)) {
      if (!Number(quantity)) continue;
      const price = prices.data?.prices?.[symbol]?.usd;
      if (!(price > 0)) { walletValue = null; break; }
      walletValue += Number(quantity) * price;
    }
  }

  return {
    ...resolveBalance(account, walletValue),
    walletAddress, account, authenticated,
    verifyWallet, prepareSignIn, verifying, walletError,
    balances: tokens.data ?? {},
    setBalances: updater => cache.setQueryData(tokenKey, updater),
    lastPriceUpdate: prices.data?.timestamp,
    loadingBalance: session.isLoading || syncInProgress || tokens.isLoading || prices.isLoading,
    refreshBalance: async () => {
      await Promise.all([refreshUserFromBackend(), session.refetch()]);
    },
    retryBalance: () => {
      retryConnection();
      session.refetch();
      tokens.refetch();
      prices.refetch();
    },
  };
}
