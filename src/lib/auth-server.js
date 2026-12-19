import { APP_NAME } from "@/lib/brand";
import { betterAuth } from "better-auth";
import { siwe } from "better-auth/plugins";
import { username as usernamePlugin } from "better-auth/plugins";
import { admin as adminPlugin } from "better-auth/plugins";
import { verifyMessage } from "viem";
import { nextCookies } from "better-auth/next-js";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { PrismaClient } from "@prisma/client";
import { generateSiweSafeNonce } from "./siwe-nonce";

// Create a synchronous Prisma client for Better Auth
const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
});

export const auth = betterAuth({
  appName: APP_NAME,
  advanced: { skipTrailingSlashes: true },
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  secret: process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET,
  trustedOrigins: [
    process.env.NEXT_PUBLIC_URL || "http://localhost:3003",
    "http://localhost:3003",
  ],
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false, // Set to true in production if you want email verification
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        defaultValue: "USER",
        required: false,
      },
    },
  },
  plugins: [
    usernamePlugin(),
    siwe({
      domain: process.env.NEXT_PUBLIC_SIWE_DOMAIN || "localhost",
      anonymous: true,
      getNonce: async () => generateSiweSafeNonce(),
      verifyMessage: async ({ message, signature, address, chainId }) => {
        try {
          const isValid = await verifyMessage({
            address,
            message,
            signature,
          });
          if (!isValid) return false;
          // Reuse the wallet-only registration after proof of ownership. Never
          // bind a login to a privileged account or a mutable address alone.
          const normalized = address.toLowerCase();
          const registered = await prisma.user.findFirst({
            where: {
              ethereumAddress: normalized, email: normalized + "@wallet.local",
              role: "USER", accounts: { none: {} },
            },
            select: { id: true },
          });
          if (registered) {
            const existing = await prisma.walletAddress.findFirst({ where: { address } });
            if (existing && existing.userId !== registered.id) return false;
            if (!existing) {
              await prisma.walletAddress.upsert({
                where: { userId_address_chainId: { userId: registered.id, address, chainId } },
                create: { userId: registered.id, address, chainId, isPrimary: true },
                update: {},
              });
            }
          }
          return true;
        } catch {
          return false;
        }
      },
    }),
    adminPlugin({
      defaultRole: "USER",
      adminRoles: ["ADMIN"],
    }),
    nextCookies(),
  ],
});


