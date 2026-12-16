import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.js";

export const KRECEM_SCHEMA = "krecem";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Prisma + pg: sve tabele žive u šemi `krecem`. */
export function resolveDatabaseUrl(connectionString = process.env.DATABASE_URL): string {
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set.");
  }

  const url = new URL(connectionString);
  url.searchParams.set("schema", KRECEM_SCHEMA);

  const options = url.searchParams.get("options") ?? "";
  if (!/search_path/i.test(options)) {
    const searchPathOpt = `-csearch_path=${KRECEM_SCHEMA}`;
    url.searchParams.set(
      "options",
      options.trim() ? `${options.trim()} ${searchPathOpt}` : searchPathOpt
    );
  }

  return url.toString();
}

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: resolveDatabaseUrl() });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
