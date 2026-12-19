"use client";

import dynamic from "next/dynamic";
import DashboardLoading from "@/components/DashboardLoading";

const DashboardShell = dynamic(
  () => import("@/components/DashboardShell"),
  { ssr: false, loading: DashboardLoading }
);

export default function DashboardLayout({ children }) {
  return <DashboardShell>{children}</DashboardShell>;
}
