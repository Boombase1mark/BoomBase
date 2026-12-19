"use client";

import { createContext, useContext, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { useWalletSession } from "@/hooks/useWalletSession";
import { useRouter, usePathname } from "next/navigation";

const UserContext = createContext();

export function useUser() {
  const context = useContext(UserContext);
  if (!context) throw new Error("useUser must be used within a UserProvider");
  return context;
}

export function UserProvider({ children }) {
  const { address, chainId, status } = useAccount();
  const router = useRouter();
  const pathname = usePathname();
  const walletAddress = status === "connected" ? address : undefined;
  const account = useQuery({
    queryKey: ["wallet-account", walletAddress, chainId],
    enabled: !!walletAddress && !!chainId,
    refetchInterval: 5000,
    retry: 1,
    queryFn: async ({ signal, client, queryKey }) => {
      const registered = client.getQueryData(queryKey);
      const response = registered
        ? await fetch("/api/users/?address=" + walletAddress, { signal, cache: "no-store" })
        : await fetch("/api/auth/wallet/", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ address: walletAddress, chainId }), signal,
          });
      const data = await response.json();
      if (!response.ok || !data.user || data.user.ethereumAddress?.toLowerCase() !== walletAddress.toLowerCase()) {
        throw new Error(data.error || "Account unavailable");
      }
      return data.user;
    },
  });
  const backendUser = account.data;
  const walletSession = useWalletSession(
    walletAddress, backendUser, ["/portfolio", "/settings"].includes(pathname.replace(/\/$/, ""))
  );

  useEffect(() => {
    if (pathname === "/" && walletAddress) router.replace("/portfolio");
  }, [pathname, walletAddress, router]);

  return (
    <UserContext.Provider value={{
      walletAddress, backendUser, userId: backendUser?.id, walletSession,
      syncInProgress: account.isLoading, connectionError: account.error?.message,
      refreshUserFromBackend: account.refetch, retryConnection: account.refetch,
    }}>
      {children}
    </UserContext.Provider>
  );
}
