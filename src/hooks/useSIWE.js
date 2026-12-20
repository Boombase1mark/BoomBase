import { useState, useCallback } from "react";
import { useAccount, useSignMessage } from "wagmi";
import { getAddress } from "viem";
import { authClient } from "@/lib/auth-client";
import { buildPreparedSiweMessage } from "@/lib/siwe-payload";

function mapSiweConstructionError(err) {
  const rawMessage = err?.message || "";
  const code = err?.code;
  if (code === "INVALID_NONCE") {
    return "Wallet authentication nonce is invalid. Please reconnect and try again.";
  }
  if (code === "INVALID_DOMAIN" || code === "INVALID_URI") {
    return "Wallet authentication domain is invalid. Refresh and try again.";
  }
  if (code === "INVALID_CHAIN_ID") {
    return "Your wallet reported an unsupported chain id. Please switch to Ethereum Mainnet and try again.";
  }
  if (rawMessage.includes("EIP-55")) {
    return "Wallet returned an address without the required checksum. Please switch networks in your wallet or reconnect.";
  }
  if (rawMessage.includes("chain-id")) {
    return "Your wallet reported an unsupported chain id. Please switch to Ethereum Mainnet and try again.";
  }
  if (rawMessage.includes("max line number")) {
    return "Wallet sent an unexpectedly formatted SIWE payload. Reconnect or upgrade your wallet before trying again.";
  }
  return null;
}

// Development can compile the authentication route on the first signature.
const requestTimeout = process.env.NODE_ENV === "development" ? 30000 : 15000;

export function useSIWE() {
  const { address, chainId, connector } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [error, setError] = useState(null);

  const prepareSignIn = useCallback(async () => {
    if (!address || !chainId || !connector) throw new Error("Wallet not connected");
    const { data, error } = await authClient.siwe.nonce({
      fetchOptions: { timeout: requestTimeout },
    });
    if (error || !data?.nonce) throw new Error("Could not prepare wallet verification. Please retry.");
    const message = buildPreparedSiweMessage({
      domain: window.location.hostname,
      address: getAddress(address),
      uri: window.location.origin,
      chainId: Number(chainId),
      nonce: data.nonce,
    });
    return { message, address, chainId, connector, preparedAt: Date.now() };
  }, [address, chainId, connector]);

  const signIn = useCallback(async (challenge) => {
    if (!address || !chainId) {
      setError("Wallet not connected");
      return { success: false, error: "Wallet not connected" };
    }

    setIsAuthenticating(true);
    setError(null);

    try {
      if (!authClient) {
        throw new Error("Authentication client not initialized");
      }

      if (challenge && (challenge.address !== address || challenge.chainId !== chainId ||
          challenge.connector !== connector || Date.now() - challenge.preparedAt > 120000)) {
        throw new Error("Verification request expired or the wallet changed. Try Verify wallet again.");
      }
      let checksumAddress;
      try {
        checksumAddress = getAddress(address);
      } catch (addrErr) {
        const addrMessage =
          "Wallet returned an invalid address. Please reconnect and ensure you're using a standard EVM account.";
        setError(addrMessage);
        return { success: false, error: addrMessage };
      }

      const normalizedChainId = Number(chainId);
      if (!Number.isInteger(normalizedChainId) || normalizedChainId <= 0) {
        const chainMessage =
          "Unsupported chain id from wallet. Switch to Ethereum Mainnet (chain id 1) and try again.";
        setError(chainMessage);
        return { success: false, error: chainMessage };
      }

      let preparedMessage;
      try {
        // A prepared request lets the wallet open directly from the user's click.
        preparedMessage = challenge ? challenge.message : (await prepareSignIn()).message;
      } catch (messageError) {
        const friendly = mapSiweConstructionError(messageError);
        if (friendly) {
          setError(friendly);
          return { success: false, error: friendly };
        }
        throw messageError;
      }

      // Step 3: Sign message with wallet
      // A wallet app can leave the request unresolved after the user switches back.
      // Ignore late approvals after the timeout instead of starting a stale session.
      let timer;
      let signature;
      try {
        signature = await Promise.race([
          signMessageAsync({ message: preparedMessage, account: checksumAddress, connector }),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error("Your wallet did not return a signature. Check for a pending request in your wallet, then try Verify wallet again.")), 90000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }

      // Step 4: Verify signature with Better Auth
      const { data: verifyData, error: verifyError } = await authClient.siwe.verify({
        message: preparedMessage,
        signature,
        fetchOptions: { timeout: requestTimeout },
      });

      if (verifyError || !verifyData) {
        throw new Error(verifyError?.message || "Verification failed");
      }

      return { 
        success: true, 
        user: verifyData.user,
        session: verifyData.session 
      };

    } catch (err) {
      if (err.code !== 4001 && !/rejected/i.test(err.message)) {
        console.error("SIWE authentication error:", err);
      }

      // Handle common mobile wallet errors with user-friendly messages
      let errorMessage = err.message || "Authentication failed";

      if (err.message?.includes("User rejected") || err.message?.includes("rejected")) {
        errorMessage = "Signature request was rejected. Please try again.";
      } else if (err.message?.includes("timeout") || err.message?.includes("timed out")) {
        errorMessage = "Connection timed out. Please check your internet and try again.";
      } else if (err.message?.includes("network") || err.message?.includes("fetch")) {
        errorMessage = "Network error. Please check your connection and try again.";
      } else if (err.code === 4001) {
        errorMessage = "You cancelled the signature request.";
      }

      setError(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      setIsAuthenticating(false);
    }
  }, [address, chainId, connector, prepareSignIn, signMessageAsync]);

  const signOut = useCallback(async () => {
    try {
      await authClient.signOut();
      return { success: true };
    } catch (err) {
      console.error("Sign out error:", err);
      return { success: false, error: err.message };
    }
  }, []);

  return {
    signIn,
    prepareSignIn,
    signOut,
    isAuthenticating,
    error,
    address,
    chainId,
  };
}

