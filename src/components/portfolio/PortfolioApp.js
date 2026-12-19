"use client";

import styles from "../../styles/Landing.module.css";
import dashboard from "./PortfolioDashboard.module.css";
import { useState, useEffect } from "react";
import MarketList from "@/app/(wallet)/(dashboard)/market/MarketList";
import { usePortfolioBalance } from "@/hooks/usePortfolioBalance";
import { useAccount } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { ethers } from "ethers";
import QRCode from "qrcode";
import { RECEIVING_ADDRESSES } from "@/lib/config";
import { getBitcoinBalance } from "@/lib/bitcoin-simple";
import {
  getUSDTBalance,
  getUSDCBalance,
  transferUSDT,
  transferUSDC,
  getTokenInfo,
} from "@/lib/usdt-transactions";
import {
  createTransaction,
  createDeposit,
  createWithdrawal,
} from "@/lib/user-actions";

export default function PortfolioApp() {
  const { address: rkAddress, isConnected } = useAccount();
  
  const [dismissedError, setDismissedError] = useState(null);
  const {
    portfolioValue, available, account, balances, setBalances, lastPriceUpdate, walletError: siweError,
    loadingBalance, authenticated: backendUser,
  } = usePortfolioBalance({ loadTokens: true });
  const userId = backendUser?.id;
  const withdrawable = backendUser?.withdrawable ?? 0;
  const hasWallet = Boolean(isConnected && rkAddress);

  const [showDepositModal, setShowDepositModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showProofModal, setShowProofModal] = useState(false);
  const [depositAmount, setDepositAmount] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [selectedToken, setSelectedToken] = useState("ETH");
  const [isProcessing, setIsProcessing] = useState(false);
  const [withdrawToAddress, setWithdrawToAddress] = useState("");
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
  const [transactionHash, setTransactionHash] = useState("");
  const [transactionScreenshot, setTransactionScreenshot] = useState(null);
  const [depositAddresses, setDepositAddresses] = useState({
    BTC: RECEIVING_ADDRESSES.BTC,
    ETH: RECEIVING_ADDRESSES.ETH,
    USDT: RECEIVING_ADDRESSES.USDT,
    USDC: RECEIVING_ADDRESSES.ETH,
    BNB: RECEIVING_ADDRESSES.ETH,
    SOL: "",
  });

  // Fetch deposit addresses from API
  useEffect(() => {
    if (!hasWallet) return;
    const fetchDepositAddresses = async () => {
      try {
        const res = await fetch("/api/deposit-addresses/");
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.addresses) {
            const addressMap = {};
            data.addresses.forEach((addr) => {
              addressMap[addr.token] = addr.address;
            });
            setDepositAddresses(addressMap);
          }
        }
      } catch (error) {
        console.error("Failed to fetch deposit addresses:", error);
        // Keep using env fallback addresses
      }
    };
    fetchDepositAddresses();
  }, [hasWallet]);


  const getReceivingAddress = (token) => {
    return depositAddresses[token] || depositAddresses.ETH || "";
  };

  const getNetworkName = (token) => {
    const networkMap = {
      BTC: "Bitcoin Network",
      ETH: "Ethereum Mainnet",
      BNB: "BSC (Binance Smart Chain)",
      SOL: "Solana Network",
      USDT: "Ethereum Mainnet",
      USDC: "Ethereum Mainnet",
    };
    return networkMap[token] || "Unknown Network";
  };

  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      alert("Address copied to clipboard!");
    } catch (err) {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      alert("Address copied to clipboard!");
    }
  };

  const generateQRCode = async (address) => {
    setQrCodeDataUrl("");
    if (!address) return;
    try {
      const qrDataUrl = await QRCode.toDataURL(address, {
        width: 200,
        margin: 2,
        color: { dark: "#000000", light: "#FFFFFF" },
      });
      setQrCodeDataUrl(qrDataUrl);
    } catch (error) {
      console.error("Error generating QR code:", error);
    }
  };

  const generateUserId = () => {
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const numbers = "0123456789";
    let result = "";
    for (let i = 0; i < 3; i++)
      result += letters.charAt(Math.floor(Math.random() * letters.length));
    for (let i = 0; i < 3; i++)
      result += numbers.charAt(Math.floor(Math.random() * numbers.length));
    return result;
  };

  const generateUserIdFromAddress = (address) => {
    if (!address) return generateUserId();
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const numbers = "0123456789";
    let result = "";
    for (let i = 0; i < 3; i++) {
      const charCode = address.charCodeAt(i + 2) || 0;
      result += letters[charCode % letters.length];
    }
    for (let i = 0; i < 3; i++) {
      const charCode = address.charCodeAt(i + 5) || 0;
      result += numbers[charCode % numbers.length];
    }
    return result;
  };

  const handleProofSubmission = async () => {
    if (!transactionHash || !transactionScreenshot) {
      alert("Please provide both transaction hash and screenshot");
      return;
    }
    setIsProcessing(true);
    try {
      const proofData = {
        userId,
        rkAddress,
        token: selectedToken,
        transactionHash: transactionHash.slice(-6),
        screenshot: transactionScreenshot,
        timestamp: new Date().toISOString(),
      };
      createDeposit(
        userId,
        rkAddress,
        selectedToken,
        depositAmount,
        transactionHash,
        transactionScreenshot
      );
      alert("Proof submitted successfully! Admin will review your deposit.");
      setShowProofModal(false);
      setTransactionHash("");
      setTransactionScreenshot(null);
    } catch (error) {
      console.error("Error submitting proof:", error);
      alert("Error submitting proof. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (
      file &&
      file.type &&
      typeof file.type === "string" &&
      file.type.startsWith("image/")
    ) {
      setTransactionScreenshot(file);
    } else {
      alert("Please select a valid image file");
    }
  };

  const handleDeposit = async () => {
    if (!rkAddress) {
      alert("Please connect your wallet first.");
      return;
    }
    if (!depositAmount || parseFloat(depositAmount) <= 0) {
      alert("Please enter a valid amount.");
      return;
    }
    setIsProcessing(true);
    try {
      if (selectedToken === "ETH") {
        const provider =
          typeof window !== "undefined" && window.ethereum
            ? new ethers.BrowserProvider(window.ethereum)
            : null;
        const signer = provider ? await provider.getSigner() : null;
        if (!signer) throw new Error("Wallet not connected");
        const amountInWei = ethers.parseEther(depositAmount);
        const tx = { to: rkAddress, value: amountInWei };
        const transaction = await signer.sendTransaction(tx);
        await transaction.wait();
        alert(`ETH deposit successful! Transaction hash: ${transaction.hash}`);
        try {
          await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              rkAddress,
              token: "ETH",
              type: "deposit",
              amount: parseFloat(depositAmount),
              transactionHash: transaction.hash,
              status: "completed",
            }),
          });
        } catch {}
        await createTransaction(
          userId,
          rkAddress,
          "ETH",
          "deposit",
          depositAmount,
          transaction.hash
        );
        if (provider) {
          const newEthBalance = await provider.getBalance(rkAddress);
          const ethBalanceFormatted = ethers.formatEther(newEthBalance);
          setBalances((prev) => ({
            ...prev,
            ETH: parseFloat(ethBalanceFormatted).toFixed(4),
          }));
        }
      } else if (selectedToken === "BTC") {
        const depositAddress = depositAddresses.BTC;
        alert(
          `BTC deposit initiated!\n\nAmount: ${depositAmount} BTC\nTo: ${depositAddress}\n\nNote: Real BTC transactions require private key access. This is a demo.`
        );
        try {
          await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              rkAddress,
              token: "BTC",
              type: "deposit",
              amount: parseFloat(depositAmount),
              transactionHash: null,
              status: "pending",
            }),
          });
        } catch {}
        setTimeout(async () => {
          try {
            const newBtcBalance = await getBitcoinBalance(depositAddress);
            setBalances((prev) => ({ ...prev, BTC: newBtcBalance.toFixed(8) }));
          } catch {}
        }, 5000);
      } else if (selectedToken === "USDT") {
        const provider =
          typeof window !== "undefined" && window.ethereum
            ? new ethers.BrowserProvider(window.ethereum)
            : null;
        const signer = provider ? await provider.getSigner() : null;
        if (!signer) throw new Error("Wallet not connected");
        if (!provider) throw new Error("Provider not available");
        const currentBalance = await getUSDTBalance(rkAddress, provider);
        if (parseFloat(depositAmount) > currentBalance)
          throw new Error(
            `Insufficient USDT balance. Available: ${currentBalance} USDT`
          );
        const depositAddress = depositAddresses.USDT;
        const result = await transferUSDT(
          rkAddress,
          depositAddress,
          depositAmount,
          signer
        );
        alert(
          `USDT deposit successful!\n\nAmount: ${depositAmount} USDT\nTransaction Hash: ${result.txHash}`
        );
        try {
          await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              rkAddress,
              token: "USDT",
              type: "deposit",
              amount: parseFloat(depositAmount),
              transactionHash: result.txHash,
              status: "completed",
            }),
          });
        } catch {}
        await createTransaction(
          userId,
          rkAddress,
          "USDT",
          "deposit",
          depositAmount,
          result.txHash
        );
        const newBalance = await getUSDTBalance(rkAddress, provider);
        setBalances((prev) => ({ ...prev, USDT: newBalance.toFixed(2) }));
      } else if (selectedToken === "USDC") {
        const provider =
          typeof window !== "undefined" && window.ethereum
            ? new ethers.BrowserProvider(window.ethereum)
            : null;
        const signer = provider ? await provider.getSigner() : null;
        if (!signer) throw new Error("Wallet not connected");
        if (!provider) throw new Error("Provider not available");
        const currentBalance = await getUSDCBalance(rkAddress, provider);
        if (parseFloat(depositAmount) > currentBalance)
          throw new Error(
            `Insufficient USDC balance. Available: ${currentBalance} USDC`
          );
        const depositAddress = depositAddresses.USDC;
        const result = await transferUSDC(
          rkAddress,
          depositAddress,
          depositAmount,
          signer
        );
        alert(
          `USDC deposit successful!\n\nAmount: ${depositAmount} USDC\nTransaction Hash: ${result.txHash}`
        );
        try {
          await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId,
              rkAddress,
              token: "USDC",
              type: "deposit",
              amount: parseFloat(depositAmount),
              transactionHash: result.txHash,
              status: "completed",
            }),
          });
        } catch {}
        await createTransaction(
          userId,
          rkAddress,
          "USDC",
          "deposit",
          depositAmount,
          result.txHash
        );
        const newBalance = await getUSDCBalance(rkAddress, provider);
        setBalances((prev) => ({ ...prev, USDC: newBalance.toFixed(2) }));
      }
      setShowDepositModal(false);
      setDepositAmount("");
    } catch (error) {
      console.error("Deposit failed:", error);
      alert(`Deposit failed: ${error.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawAmount || parseFloat(withdrawAmount) <= 0) {
      alert("Please enter a valid amount.");
      return;
    }
    if (!withdrawToAddress || withdrawToAddress.trim() === "") {
      alert("Please enter a destination address.");
      return;
    }
    // Check against backend USD balance (from wallet or auth session)
    const currentBalance = withdrawable;
    if (currentBalance <= 0) {
      alert("You don't have any balance to withdraw. Please deposit funds first.");
      return;
    }
    if (parseFloat(withdrawAmount) > currentBalance) {
      alert(`Insufficient balance for withdrawal. Available: $${currentBalance.toFixed(2)} USD`);
      return;
    }
    setIsProcessing(true);
    try {
      // Get current user (from backend or auth session)
      const currentUser = backendUser;
      
      // Check if user is loaded
      if (!currentUser) {
        throw new Error("Please connect your wallet or sign in first");
      }

      // Create withdrawal request (USD-based simulator)
      const result = await createWithdrawal(
        currentUser.id,
        currentUser.ethereumAddress || rkAddress || "simulator",
        selectedToken,
        withdrawAmount,
        withdrawToAddress.trim(),
        "simulator"
      );

      if (result.success) {
        alert(
          `✅ Withdrawal request submitted successfully!\n\n` +
          `Amount: $${withdrawAmount} USD\n` +
          `Token: ${selectedToken}\n` +
          `To: ${withdrawToAddress.trim()}\n\n` +
          `Your request will be reviewed by an admin.`
        );
        setShowWithdrawModal(false);
        setWithdrawAmount("");
        setWithdrawToAddress("");
      } else {
        throw new Error(result.error || "Withdrawal request failed");
      }
    } catch (error) {
      console.error("Withdrawal error:", error);
      alert(`❌ Withdrawal failed: ${error.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const getCurrentBalance = () => balances[selectedToken] || "0.0000";

  const displayError = siweError !== dismissedError ? siweError : null;
  const displayId = hasWallet ? ethers.id(rkAddress.toLowerCase()).slice(2, 10).toUpperCase() : null;

  return (
    <main className={dashboard.page}>
      {/* Error Banner for Mobile Connection Issues */}
      {displayError && (
        <div className={styles.errorBanner}>
          <span>{displayError}</span>
          <button
            className={styles.dismissError}
            onClick={() => setDismissedError(siweError)}
          >
            Dismiss
          </button>
        </div>
      )}
      <section className={dashboard.balanceCard} aria-labelledby="valuation-heading">
        <header className={dashboard.profile}>
          <div>
            <p className={dashboard.greeting}>{hasWallet ? "Welcome" : "Hello Trader"}</p>
            <h1 id="valuation-heading">Asset Valuation</h1>
          </div>
          {hasWallet ? (
            <span className={dashboard.identity}>ID {displayId}</span>
          ) : (
            <ConnectButton label="Connect Wallet" />
          )}
        </header>

        {hasWallet && (
          <>
            <div className={dashboard.balanceContent}>
              <div className={dashboard.currency}><span aria-hidden="true">$</span> USD</div>
              <h2 id="balance-heading">Trading balance</h2>
              <p className={dashboard.balanceValue}>
                {portfolioValue === null ? (loadingBalance ? "Loading…" : "Unavailable") : portfolioValue.toLocaleString("en-US", { style: "currency", currency: "USD" })}
              </p>
              {account?.openingCredit > 0 && <p className={dashboard.updated}>
                Initial wallet value is trading credit only. Withdrawable: {account.withdrawable.toLocaleString("en-US", {style: "currency", currency: "USD"})}
              </p>}
              {available === null && portfolioValue !== null && <p className={dashboard.updated}>Wallet value only · Trading balance unavailable</p>}
              {available === null && lastPriceUpdate && (
                <p className={dashboard.updated}>
                  Prices updated {new Date(lastPriceUpdate).toLocaleTimeString()}
                </p>
              )}
            </div>

            <div className={dashboard.actions}>
              <button
                onClick={() => {
                  setShowDepositModal(true);
                  generateQRCode(getReceivingAddress(selectedToken));
                }}
              >
                <span aria-hidden="true">↓</span> Deposit
              </button>
              <button
                type="button"
                onClick={() => setShowWithdrawModal(true)}
                disabled={!backendUser || withdrawable <= 0}
              >
                <span aria-hidden="true">↑</span> Withdraw
              </button>
            </div>
          </>
        )}
      </section>

      {hasWallet && showDepositModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => !isProcessing && setShowDepositModal(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Deposit Funds</h3>
              <button
                className={styles.modalClose}
                onClick={() => setShowDepositModal(false)}
                disabled={isProcessing}
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.inputGroup}>
                <label>Token</label>
                <select
                  value={selectedToken}
                  onChange={(e) => {
                    setSelectedToken(e.target.value);
                    generateQRCode(getReceivingAddress(e.target.value));
                  }}
                  disabled={isProcessing}
                  className={styles.modalSelect}
                >
                  <option value="ETH">Ethereum (ETH)</option>
                  <option value="BTC">Bitcoin (BTC)</option>
                  <option value="BNB">Binance Coin (BNB)</option>
                  <option value="SOL">Solana (SOL)</option>
                  <option value="USDT">Tether (USDT)</option>
                  <option value="USDC">USD Coin (USDC)</option>
                </select>
              </div>
              <div className={styles.modalInfo}>
                <p>
                  Current Balance: $
                  {typeof backendUser?.balance === "number"
                    ? backendUser.balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                    : "0.00"}{" "}
                  USD
                </p>
                <p>
                  Network: {getNetworkName(selectedToken)}
                </p>
                <div className={styles.receivingAddress}>
                  <label>Receiving Address:</label>
                  {getReceivingAddress(selectedToken) ? (
                    <>
                      <div className={styles.addressDisplay}>
                        <code>{getReceivingAddress(selectedToken)}</code>
                        <button
                          className={styles.copyButton}
                          onClick={() =>
                            copyToClipboard(getReceivingAddress(selectedToken))
                          }
                          title="Copy address"
                        >
                          Copy
                        </button>
                      </div>
                      {qrCodeDataUrl && (
                        <div className={styles.qrCodeContainer}>
                          <img
                            src={qrCodeDataUrl}
                            alt="QR Code"
                            className={styles.qrCode}
                          />
                          <p>Scan QR code to get the address</p>
                        </div>
                      )}
                      <p className={styles.addressNote}>
                        Send {selectedToken} to this address to complete your
                        deposit
                      </p>
                    </>
                  ) : (
                    <p role="status">Deposit address unavailable.</p>
                  )}
                </div>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.modalButtonSecondary}
                onClick={() => setShowDepositModal(false)}
                disabled={isProcessing}
              >
                Cancel
              </button>
              <button
                className={styles.modalButtonPrimary}
                onClick={() => {
                  setShowDepositModal(false);
                  setShowProofModal(true);
                }}
                disabled={isProcessing}
              >
                Submit Proof
              </button>
            </div>
          </div>
        </div>
      )}

      {hasWallet && showProofModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => !isProcessing && setShowProofModal(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Submit Transaction Proof</h3>
              <button
                className={styles.modalClose}
                onClick={() => setShowProofModal(false)}
                disabled={isProcessing}
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.inputGroup}>
                <label>Transaction Hash (Last 6 digits)</label>
                <input
                  type="text"
                  value={transactionHash}
                  onChange={(e) => setTransactionHash(e.target.value)}
                  placeholder="Enter last 6 digits of transaction hash"
                  disabled={isProcessing}
                  className={styles.modalInput}
                />
              </div>
              <div className={styles.inputGroup}>
                <label>Transaction Screenshot</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  disabled={isProcessing}
                  className={styles.modalInput}
                />
                {transactionScreenshot && (
                  <p className={styles.fileSelected}>
                    File selected: {transactionScreenshot.name}
                  </p>
                )}
              </div>
              <div className={styles.modalInfo}>
                <p>
                  <strong>User ID:</strong> {userId}
                </p>
                <p>
                  <strong>Token:</strong> {selectedToken}
                </p>
                <p>
                  <strong>Wallet Address:</strong> {rkAddress}
                </p>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.modalButtonSecondary}
                onClick={() => setShowProofModal(false)}
                disabled={isProcessing}
              >
                Cancel
              </button>
              <button
                className={styles.modalButtonPrimary}
                onClick={handleProofSubmission}
                disabled={
                  isProcessing || !transactionHash || !transactionScreenshot
                }
              >
                {isProcessing ? "Submitting..." : "Submit Proof"}
              </button>
            </div>
          </div>
        </div>
      )}

      {hasWallet && showWithdrawModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => !isProcessing && setShowWithdrawModal(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>Withdraw Funds</h3>
              <button
                className={styles.modalClose}
                onClick={() => {
                  setShowWithdrawModal(false);
                  setWithdrawToAddress("");
                }}
                disabled={isProcessing}
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.inputGroup}>
                <label>Amount (USD)</label>
                <input
                  type="number"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder="0.00"
                  step="0.01"
                  min="0"
                  max={withdrawable}
                  disabled={isProcessing}
                  className={styles.modalInput}
                />
              </div>
              <div className={styles.inputGroup}>
                <label>Token</label>
                <select
                  value={selectedToken}
                  onChange={(e) => setSelectedToken(e.target.value)}
                  disabled={isProcessing}
                  className={styles.modalSelect}
                >
                  <option value="ETH">Ethereum (ETH)</option>
                  <option value="BTC">Bitcoin (BTC)</option>
                  <option value="BNB">Binance Coin (BNB)</option>
                  <option value="SOL">Solana (SOL)</option>
                  <option value="USDT">Tether (USDT)</option>
                  <option value="USDC">USD Coin (USDC)</option>
                </select>
              </div>
              <div className={styles.inputGroup}>
                <label>Destination Address</label>
                <input
                  type="text"
                  value={withdrawToAddress}
                  onChange={(e) => setWithdrawToAddress(e.target.value)}
                  placeholder={selectedToken === "BTC" ? "bc1..." : "0x..."}
                  disabled={isProcessing}
                  className={styles.modalInput}
                />
                <small className={styles.inputHelp}>
                  Paste the {selectedToken} address you want to withdraw to
                </small>
              </div>
              <div className={styles.modalInfo}>
                <p>
                  Withdrawable: {withdrawable.toLocaleString("en-US", { style: "currency", currency: "USD" })}
                </p>
                <p>
                  Network: {getNetworkName(selectedToken)}
                </p>
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                className={styles.modalButtonSecondary}
                onClick={() => {
                  setShowWithdrawModal(false);
                  setWithdrawToAddress("");
                }}
                disabled={isProcessing}
              >
                Cancel
              </button>
              <button
                className={styles.modalButtonPrimary}
                onClick={handleWithdraw}
                disabled={
                  isProcessing ||
                  !withdrawAmount ||
                  parseFloat(withdrawAmount) <= 0 ||
                  parseFloat(withdrawAmount) >
                    withdrawable ||
                  !withdrawToAddress.trim()
                }
              >
                {isProcessing ? "Processing..." : "Withdraw"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={dashboard.assets}>
        <MarketList title="Crypto Assets" limit={10} compact />
      </div>
    </main>
  );
}
