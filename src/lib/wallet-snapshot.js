import { createPublicClient, erc20Abi, formatUnits, http } from "viem";
import { mainnet, polygon, optimism, arbitrum, base } from "viem/chains";
import { getTokenContractsForChain } from "./config";
import { valueHoldings } from "./opening-credit";

const networks = [mainnet, polygon, optimism, arbitrum, base];

export async function walletSnapshot(address, chainId) {
  const chain = networks.find(network => network.id === chainId);
  if (!chain) throw new Error("Unsupported network");
  const client = createPublicClient({
    chain,
    transport: http(process.env["WALLET_RPC_" + chainId], { timeout: 6000, retryCount: 1 }),
  });
  const blockNumber = await client.getBlockNumber();
  const tokens = getTokenContractsForChain(chainId);
  const nativeId = chainId === polygon.id ? "polygon-ecosystem-token" : "ethereum";
  async function tokenBalance(contract) {
    if (!contract) return 0;
    const token = { address: contract.toLowerCase(), abi: erc20Abi, blockNumber };
    const [amount, decimals] = await Promise.all([
      client.readContract({ ...token, functionName: "balanceOf", args: [address] }),
      client.readContract({ ...token, functionName: "decimals" }),
    ]);
    return Number(formatUnits(amount, decimals));
  }
  const [native, tether, usdc] = await Promise.all([
    client.getBalance({ address, blockNumber }), tokenBalance(tokens.USDT), tokenBalance(tokens.USDC),
  ]);
  const holdings = {
    [nativeId]: Number(formatUnits(native, chain.nativeCurrency.decimals)),
    tether, "usd-coin": usdc,
  };
  let prices = {};
  if (Object.values(holdings).some(Boolean)) {
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=" +
      Object.keys(holdings).join(",") + "&vs_currencies=usd",
      { next: { revalidate: 30 }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error("Wallet pricing unavailable");
    prices = await res.json();
  }
  return { amount: valueHoldings(holdings, prices), chainId, block: String(blockNumber), holdings };
}
