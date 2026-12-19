// Only retry the read-only cookie check. Signing and placing an order are separate actions.
export async function readWalletSession() {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), attempt ? 10000 : 15000);
    try {
      const response = await fetch("/api/auth/wallet/", {
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401) return null;
      if (!response.ok) {
        if (response.status === 429) throw new Error("Too many session checks. Please wait a minute and retry.");
        if (response.status < 500 && response.status !== 408) {
          throw new Error("Session check refused. Please refresh the page.");
        }
        if (attempt) throw new Error("Wallet verification is temporarily unavailable. Please retry.");
      } else {
        const data = await response.json();
        if (data?.userId === null) return null;
        if (typeof data?.userId === "string" && data.userId) return { id: data.userId };
        throw new Error("Unexpected session response. Please refresh the page.");
      }
    } catch (error) {
      if (!controller.signal.aborted && !(error instanceof TypeError || error instanceof SyntaxError)) throw error;
      if (attempt) throw new Error("Wallet verification interrupted. Check your connection and retry.");
    } finally {
      clearTimeout(timer);
    }
    await new Promise(resolve => setTimeout(resolve, 350));
  }
}
