import { createPublicClient, erc20Abi, formatUnits, http } from "viem";
import { mainnet, polygon, optimism, arbitrum, base } from "viem/chains";
import { getTokenContractsForChain } from "./config";
import { valueHoldings } from "./opening-credit";

const networks = [mainnet, polygon, optimism, arbitrum, base];

async function readHoldings(address, chain, rpcUrl) {
  const client = createPublicClient({
    chain,
    transport: http(rpcUrl, { timeout: 4000, retryCount: 0 }),
  });
  const [rpcChainId, blockNumber] = await Promise.all([
    client.getChainId(), client.getBlockNumber(),
  ]);
  if (rpcChainId !== chain.id) throw new Error("Wallet RPC is on the wrong network");
  const tokens = getTokenContractsForChain(chain.id);
  const nativeId = chain.id === polygon.id ? "polygon-ecosystem-token" : "ethereum";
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
  return { blockNumber, holdings };
}

export async function walletSnapshot(address, chainId) {
  const chain = networks.find(network => network.id === chainId);
  if (!chain) throw new Error("Unsupported network");

  const endpoints = new Set([
    process.env["WALLET_RPC_" + chainId]?.trim(),
    chainId === mainnet.id ? "https://ethereum-rpc.publicnode.com" : undefined,
    ...chain.rpcUrls.default.http,
  ].filter(Boolean));
  let snapshot;
  for (const endpoint of endpoints) {
    try {
      // Read all balances at one block on the same provider.
      snapshot = await readHoldings(address, chain, endpoint);
      break;
    } catch {
      // Custom RPC URLs can contain credentials. Keep them out of logs.
      continue;
    }
  }
  if (!snapshot) throw new Error("Wallet RPC providers unavailable");

  const { blockNumber, holdings } = snapshot;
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
