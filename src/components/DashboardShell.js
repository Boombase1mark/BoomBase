"use client";

import { useAccount } from "wagmi";
import { usePathname } from "next/navigation";
import Navigation, { DashboardHeader } from "@/components/Navigation";
import styles from "./DashboardShell.module.css";

export default function DashboardShell({ children }) {
  const { address, isConnected } = useAccount();
  const trading = usePathname().replace(/\/$/, "") === "/trade";
  return (
    <div className={styles.shell} data-trading={trading}>
      <DashboardHeader />
      <div key={isConnected ? address : "guest"} className={styles.content}>{children}</div>
      <Navigation />
    </div>
  );
}
