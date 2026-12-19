import { APP_NAME } from "@/lib/brand";

export const metadata = {
  title: `Admin Panel | ${APP_NAME}`,
};

export default function AdminLayout({ children }) {
  return children;
}
