import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../apps/api/src/generated/prisma/client.js";
import { resolveDatabaseUrl } from "../apps/api/src/infrastructure/database/client.js";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: resolveDatabaseUrl() }),
});

async function main() {
  const [verticals, jobs] = await Promise.all([
    prisma.serviceVertical.count(),
    prisma.serviceJobType.count(),
  ]);
  console.log({ verticals, jobs });
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
