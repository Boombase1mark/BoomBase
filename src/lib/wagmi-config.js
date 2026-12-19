import { mainnet, polygon, optimism, arbitrum, base } from "wagmi/chains";
import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { APP_NAME } from "@/lib/brand";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rainbowWallet,
  trustWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";

const projectId = process.env.NEXT_PUBLIC_PROJECT_ID?.trim();
const hasWalletConnectProject = /^[a-f0-9]{32}$/i.test(projectId ?? "") &&
  !/^0+$/.test(projectId);

export const rainbowKitConfig = getDefaultConfig({
  appName: APP_NAME,
  projectId: hasWalletConnectProject ? projectId : undefined,
  wallets: [
    {
      groupName: "Wallets",
      wallets: hasWalletConnectProject
        ? [metaMaskWallet, trustWallet, coinbaseWallet, rainbowWallet, walletConnectWallet, injectedWallet]
        : [injectedWallet, coinbaseWallet],
    },
  ],
  chains: [mainnet, polygon, optimism, arbitrum, base],
  ssr: true,
});
