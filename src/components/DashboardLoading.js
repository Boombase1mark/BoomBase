import styles from "./DashboardShell.module.css";

export default function DashboardLoading() {
  return (
    <div className={styles.loading} role="status" aria-label="Loading dashboard">
      <span className={styles.spinner} aria-hidden="true" />
    </div>
  );
}
