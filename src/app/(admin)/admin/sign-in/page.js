"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../admin.module.css";
import { authClient } from "@/lib/auth-client";
import BrandLink from "@/components/BrandLink";

export default function AdminSignInPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const handleSignIn = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const isEmail = identifier.includes("@");
      if (isEmail) {
        const { error } = await authClient.signIn.email({
          email: identifier,
          password,
        });
        if (error) throw new Error(error.message || "Sign-in failed");
      } else {
        const { error } = await authClient.signIn.username({
          username: identifier,
          password,
        });
        if (error) throw new Error(error.message || "Sign-in failed");
      }
      router.replace("/admin");
    } catch (err) {
      setError(err.message || "Sign-in failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className={styles.container}>
      <div className={styles.loginContainer}>
        <div className={styles.loginCard}>
          <div className={styles.loginHeader}>
            <BrandLink className={styles.brand} />
            <h1>Admin Sign In</h1>
            <p>Use your administrator account to continue.</p>
          </div>
          <form onSubmit={handleSignIn} className={styles.loginForm}>
            <div className={styles.inputGroup}>
              <label htmlFor="identifier">Email or username</label>
              <input
                id="identifier" type="text" autoCapitalize="none" spellCheck={false}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Enter email or username"
                className={styles.passwordInput}
                required
                autoComplete="username"
              />
            </div>
            <div className={styles.inputGroup}>
              <label htmlFor="password">Password</label>
              <div className={styles.passwordField}>
              <input
                id="password" type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className={styles.passwordInput}
                required
                autoComplete="current-password"
              />
              <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? "Hide" : "Show"}
              </button>
              </div>
            </div>
            {error && <div role="alert" className={styles.errorText}>{error}</div>}
            <button type="submit" className={styles.loginButton} disabled={loading}>
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}


