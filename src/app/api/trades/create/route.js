import { NextResponse } from "next/server";
import prismaPromise from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getSpot } from "@/lib/price-service";
import { getReturnPercentage } from "@/lib/trade-return";
import { createTradeSchema } from "@/lib/validation/trades";
import { rateLimit } from "@/lib/rate-limit";

// POST - Create new binary trade
export async function POST(request) {
  try {
    const prisma = await prismaPromise;
    const auth = await requireUser(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
    }
    const { user } = auth.session;
    const body = await request.json();
    if (body.expectedUserId !== undefined && body.expectedUserId !== user.id) {
      return NextResponse.json({ success: false, error: "Account changed. Check your balance and try again." }, { status: 409 });
    }
    const ip = request.headers.get("x-forwarded-for") || "local";
    const rl = rateLimit(`trades:create:${ip}`, 30, 60_000);
    if (!rl.ok) {
      return NextResponse.json({ success: false, error: "Too many requests" }, { status: 429 });
    }
    const parsed = createTradeSchema.safeParse({
      coin: body?.coin,
      type: body?.type,
      amount: typeof body?.amount === "string" ? Number(body.amount) : body?.amount,
      timeframe: Number(body?.timeframe),
    });
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Invalid payload" }, { status: 400 });
    }
    const { coin, type, amount, timeframe } = parsed.data;

    // Check if user has sufficient balance
    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }
    if (dbUser.balance < amount) {
      return NextResponse.json(
        { success: false, error: "Insufficient balance for this trade" },
        { status: 400 }
      );
    }

    const returnPct = getReturnPercentage(timeframe);

    // Snapshot open price
    const spot = await getSpot(coin).catch(() => null);
    if (!spot) {
      return NextResponse.json({ success: false, error: "Entry price unavailable. No funds were deducted." }, { status: 503 });
    }

    // Create trade and debit in a single transaction
    const newTrade = await prisma.$transaction(async (tx) => {
      // Recheck and debit atomically, including when two requests race.
      const debit = await tx.user.updateMany({
        where: { id: user.id, balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });
      if (debit.count !== 1) return null;
      return tx.trade.create({
        data: {
          userId: user.id,
          coin: coin.toUpperCase(),
          type,
          direction: type,
          amount: parseFloat(amount),
          timeframe: parseInt(timeframe),
          returnPct,
          priceOpen: spot.usd,
          priceOpenAt: new Date(),
          status: "PENDING",
        },
        include: {
          user: {
            select: { id: true, balance: true, ethereumAddress: true },
          },
        },
      });
    });

    if (!newTrade) {
      return NextResponse.json({ success: false, error: "Insufficient balance for this trade" }, { status: 400 });
    }
    return NextResponse.json(
      {
        success: true,
        trade: newTrade,
        message: "Binary trade created successfully",
        potentialReturn: amount * (returnPct / 100),
        priceOpen: spot.usd,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating binary trade:", error);
    return NextResponse.json(
      { success: false, error: "Failed to create binary trade" },
      { status: 500 }
    );
  }
}
