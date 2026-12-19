import { APP_NAME } from "@/lib/brand";

export const metadata = {
  title: `Admin | ${APP_NAME}`,
};

export default function AdminLayout({ children }) {
  return children;
}


