import { NextResponse } from "next/server";
import { auth } from "@/lib/auth-server";
import { isAddress } from "viem";
import prismaPromise from "@/lib/prisma";
import { walletSnapshot } from "@/lib/wallet-snapshot";
import { openingCreditLog, accountBalances } from "@/lib/opening-credit";

const select = {
  id: true, email: true, ethereumAddress: true, btcAddress: true,
  balance: true, createdAt: true, auditLogs: openingCreditLog,
};

// Check the same cookie as the trade endpoint without exposing session tokens.
export async function GET(request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    return NextResponse.json({ userId: session?.user?.id ?? null }, { headers });
  } catch (error) {
    console.error("Wallet session check failed", error.name);
    return NextResponse.json({ error: "Session unavailable" }, { status: 503, headers });
  }
}

export async function POST(request) {
  const prisma = await prismaPromise;
  const body = await request.json().catch(() => null);
  if (!isAddress(body?.address ?? "", { strict: false })) {
    return NextResponse.json({ success: false, error: "Invalid address" }, { status: 400 });
  }
  const address = body.address.toLowerCase();
  const where = { ethereumAddress: address };
  const read = () => prisma.user.findUnique({ where, select });
  try {
    let user = await read();
    if (!user) {
      const snapshot = await walletSnapshot(address, body.chainId ?? 1);
      try {
        user = await prisma.user.create({
          select,
          data: {
            ethereumAddress: address, email: address + "@wallet.local", balance: snapshot.amount,
            auditLogs: { create: {
              action: "WALLET_OPENING_CREDIT", entity: "wallet", entityId: address, metadata: snapshot,
            } },
          },
        });
      } catch (error) {
        // Another tab may have registered this address while the quote was loading.
        if (error.code !== "P2002") throw error;
        user = await read();
        if (!user) throw error;
      }
    }
    return NextResponse.json({ success: true, user: accountBalances(user) });
  } catch (error) {
    console.error("Wallet registration failed", error.shortMessage ?? error.message);
    return NextResponse.json({ success: false, error: "Wallet valuation unavailable. Retry in a moment." }, { status: 503 });
  }
}
