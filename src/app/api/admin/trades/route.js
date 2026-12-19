import { NextResponse } from "next/server";
import prismaPromise from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

// GET - List all trades (admin only)
export async function GET(request) {
  const prisma = await prismaPromise;
  try {
    const auth = await requireAdmin(request);
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    // Most refreshes only need a revision, not the entire account and trade history.
    const sync = searchParams.has("since");
    let revision;
    if (sync) {
      const [accounts, pending] = await Promise.all([
        prisma.user.aggregate({ _max: { updatedAt: true }, _count: true }),
        prisma.trade.count({ where: { status: "PENDING" } }),
      ]);
      revision = [accounts._max.updatedAt?.getTime(), accounts._count, pending].join("-");
      if (revision === searchParams.get("since")) return new Response(null, { status: 204 });
    }
    const where = {};
    if (status) where.status = status;

    const trades = await prisma.trade.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            ethereumAddress: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const users = sync ? await prisma.user.findMany({
      select: { id: true, ethereumAddress: true, email: true, balance: true, btcAddress: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }) : undefined;

    // Calculate stats
    const stats = {
      total: trades.length,
      pending: trades.filter((t) => t.status === "PENDING").length,
      won: trades.filter((t) => t.status === "WON").length,
      lost: trades.filter((t) => t.status === "LOST").length,
      closed: trades.filter((t) => t.status === "CLOSED").length,
    };

    return NextResponse.json({
      success: true,
      trades, users, revision,
      stats,
    });
  } catch (error) {
    console.error("Error fetching trades:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch trades" },
      { status: 500 }
    );
  }
}
