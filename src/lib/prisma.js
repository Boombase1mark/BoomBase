import { PrismaClient } from "@prisma/client";

let prisma;

const createPrismaClient = (url) =>
  new PrismaClient({
    datasources: { db: { url } },
  });

async function initPrisma() {
  const poolUrl = process.env.DATABASE_URL;
  const directUrl =
    process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

  if (poolUrl) {
    try {
      prisma = createPrismaClient(poolUrl);
      await prisma.$connect();
      return;
    } catch (e) {
      // Primary URL failed, falling back to direct URL
    }
  }

  if (!directUrl) {
    throw new Error(
      "DATABASE_URL not found. Set DATABASE_URL or DATABASE_URL_UNPOOLED/DATABASE_URL_DIRECT/DIRECT_URL"
    );
  }

  prisma = createPrismaClient(directUrl);
  await prisma.$connect();
}

// A failed startup (for example, starting Next before configuring Postgres)
// must not poison all subsequent requests in the development process.
if (!global.walletDb) {
  global.walletDb = (async () => {
    await initPrisma();
    return prisma;
  })();
  global.walletDb.catch(() => { delete global.walletDb; });
}

export default global.walletDb;
