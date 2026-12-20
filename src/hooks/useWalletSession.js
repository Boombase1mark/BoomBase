"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { readWalletSession } from "@/lib/wallet-session";
import { accountForWallet } from "@/lib/portfolio-balance";
import { useSIWE } from "./useSIWE";

// Keep verification alive across page changes, including the landing page redirect.
export function useWalletSession(address, registeredUser, autoVerify) {
  const { signIn, prepareSignIn } = useSIWE();
  const walletId = accountForWallet(registeredUser, address)?.id;
  const attempted = useRef(null);
  const pending = useRef(null);
  const [verifying, setVerifying] = useState(false);
  const [failure, setFailure] = useState(null);
  const session = useQuery({
    queryKey: ["portfolio-session", address],
    enabled: !!address,
    retry: false,
    networkMode: "always",
    queryFn: readWalletSession,
  });
  const { refetch, data, dataUpdatedAt, isSuccess } = session;
  const verified = session.isSuccess && !!walletId && walletId === session.data?.id;

  const verifyWallet = useCallback(({ challenge, sessionOnly = false } = {}) => {
    if (!address || !walletId) return Promise.resolve(false);
    if (pending.current?.address === address) return pending.current.promise;
    attempted.current = address;
    setVerifying(true);
    setFailure(null);
    const promise = (async () => {
      // Reuse a recent check for this address. The order endpoint always checks
      // the cookie and expected user ID again before debiting the account.
      if (!challenge) {
        const current = isSuccess && Date.now() - dataUpdatedAt < 15000
          ? data
          : (await refetch({ cancelRefetch: false, throwOnError: true })).data;
        if (current?.id === walletId) return true;
        if (sessionOnly) return false;
      }
      const result = await signIn(challenge);
      if (!result.success) {
        setFailure({ address, message: result.error });
        return false;
      }
      const refreshed = await refetch({ throwOnError: true });
      if (refreshed.data?.id === walletId) return true;
      setFailure({ address, message: "Wallet session did not match. Allow cookies for this site and reconnect." });
      return false;
    })().catch(error => {
      setFailure({ address, message: error.message || "Wallet verification failed. Please retry." });
      return false;
    }).finally(() => {
      if (pending.current?.promise === promise) {
        pending.current = null;
        setVerifying(false);
      }
    });
    pending.current = { address, promise };
    return promise;
  }, [address, walletId, signIn, refetch, data, dataUpdatedAt, isSuccess]);

  useEffect(() => {
    if (!address) {
      attempted.current = null;
      setFailure(null);
      return;
    }
    if (verified) {
      attempted.current = null;
      return;
    }
    // A cancelled prompt must not reopen on every poll or page change.
    if (autoVerify && walletId && session.isSuccess && !session.isFetching && !verifying &&
        attempted.current !== address) {
      void verifyWallet();
    }
  }, [autoVerify, address, walletId, verified, session.isSuccess, session.isFetching, verifying, verifyWallet]);

  return {
    session, verifyWallet, prepareSignIn, verifying,
    walletError: !verified && failure?.address === address ? failure?.message : null,
  };
}
