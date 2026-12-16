import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../apps/api/src/generated/prisma/client.js";
import {
  getSeedJobTypes,
  getSeedVerticals,
  syncCatalogToPrisma,
} from "../apps/api/src/domain/catalog.service.js";
import { resolveDatabaseUrl } from "../apps/api/src/infrastructure/database/client.js";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: resolveDatabaseUrl() }),
});

const providers = [
  {
    id: "00000000-0000-4000-8000-000000000011",
    userId: "00000000-0000-4000-8000-000000000021",
    phone: "+381601112223",
    name: "Marko Pomoć",
    type: "ROADSIDE_HELPER" as const,
    skills: ["BATTERY_JUMP_CABLES", "TIRE_SPARE_SWAP", "FUEL_DELIVER_SITE", "CAR_UNLOCK_SAFE"],
    latitude: 44.8176,
    longitude: 20.4633,
    serviceRadiusKm: 15,
  },
  {
    id: "00000000-0000-4000-8000-000000000012",
    userId: "00000000-0000-4000-8000-000000000022",
    phone: "+381601112224",
    name: "AutoMaster Beograd",
    type: "PROFESSIONAL" as const,
    skills: ["TOW_CITY_INTERCITY", "FIELD_BELT_HOSE", "OBD2_DIAG_LIMP", "CAR_UNLOCK_SAFE", "TOW_WRECK_WINCH"],
    latitude: 44.8125,
    longitude: 20.4759,
    serviceRadiusKm: 25,
  },
];

const services = [
  {
    id: "00000000-0000-4000-8000-000000000031",
    providerId: providers[0].id,
    name: "Zamena gume",
    description: "Zamena ili krpljenje gume na licu mesta.",
    priceRsd: 1800,
    jobTypeCode: "TIRE_SPARE_SWAP",
  },
  {
    id: "00000000-0000-4000-8000-000000000032",
    providerId: providers[0].id,
    name: "Paljenje akumulatora",
    description: "Paljenje vozila na kablove i osnovna provera.",
    priceRsd: 1500,
    jobTypeCode: "BATTERY_JUMP_CABLES",
  },
  {
    id: "00000000-0000-4000-8000-000000000033",
    providerId: providers[1].id,
    name: "Mehaničar na terenu",
    description: "Dijagnostika i manja popravka na licu mesta.",
    priceRsd: 3500,
    jobTypeCode: "FIELD_BELT_HOSE",
  },
  {
    id: "00000000-0000-4000-8000-000000000034",
    providerId: providers[1].id,
    name: "Električni kvar",
    description: "Dijagnostika i otklanjanje električnih kvarova.",
    priceRsd: 4200,
    jobTypeCode: "OBD2_DIAG_LIMP",
  },
];

async function syncProviderCatalogLinks(
  providerId: string,
  skillCodes: string[]
): Promise<void> {
  const catalogDb = prisma as typeof prisma & {
    serviceJobType?: {
      findUnique: (args: unknown) => Promise<{ id: string; verticalId: string } | null>;
    };
    providerSkill?: {
      deleteMany: (args: unknown) => Promise<unknown>;
      createMany: (args: unknown) => Promise<unknown>;
    };
    providerVertical?: {
      deleteMany: (args: unknown) => Promise<unknown>;
      createMany: (args: unknown) => Promise<unknown>;
    };
  };

  if (!catalogDb.serviceJobType || !catalogDb.providerSkill || !catalogDb.providerVertical) {
    console.warn("Catalog models not in Prisma client yet — skip provider skill sync.");
    return;
  }

  const jobTypeIds: string[] = [];
  const verticalIds = new Set<string>();
  for (const code of skillCodes) {
    const row = await catalogDb.serviceJobType.findUnique({
      where: { code },
      select: { id: true, verticalId: true },
    });
    if (!row) continue;
    jobTypeIds.push(row.id);
    verticalIds.add(row.verticalId);
  }

  await catalogDb.providerSkill.deleteMany({ where: { providerId } });
  await catalogDb.providerVertical.deleteMany({ where: { providerId } });

  if (jobTypeIds.length) {
    await catalogDb.providerSkill.createMany({
      data: jobTypeIds.map((jobTypeId) => ({ providerId, jobTypeId })),
      skipDuplicates: true,
    });
  }
  if (verticalIds.size) {
    await catalogDb.providerVertical.createMany({
      data: [...verticalIds].map((verticalId) => ({ providerId, verticalId })),
      skipDuplicates: true,
    });
  }
}

async function main(): Promise<void> {
  try {
    await syncCatalogToPrisma(prisma as Parameters<typeof syncCatalogToPrisma>[0]);
    console.log(
      `Seeded catalog: ${getSeedVerticals().length} verticals, ${getSeedJobTypes().length} job types.`
    );

    const jobTypeIdByCode = new Map<string, string>();
    const catalogDb = prisma as typeof prisma & {
      serviceJobType?: {
        findMany: (args: unknown) => Promise<Array<{ id: string; code: string }>>;
      };
    };
    if (catalogDb.serviceJobType) {
      const rows = await catalogDb.serviceJobType.findMany({
        select: { id: true, code: true },
      });
      for (const row of rows) jobTypeIdByCode.set(row.code, row.id);
    }

    for (const provider of providers) {
      await prisma.user.upsert({
        where: { id: provider.userId },
        create: {
          id: provider.userId,
          phone: provider.phone,
          role: "PROVIDER",
          status: "ACTIVE",
        },
        update: {
          phone: provider.phone,
          role: "PROVIDER",
          status: "ACTIVE",
        },
      });

      await prisma.providerProfile.upsert({
        where: { id: provider.id },
        create: {
          id: provider.id,
          userId: provider.userId,
          name: provider.name,
          type: provider.type,
          skills: provider.skills,
          serviceRadiusKm: provider.serviceRadiusKm,
          verificationStatus: "VERIFIED",
          workStatus: "ONLINE_AVAILABLE",
          ratingAverage: 0,
          available: true,
          latitude: provider.latitude,
          longitude: provider.longitude,
        },
        update: {
          name: provider.name,
          type: provider.type,
          skills: provider.skills,
          serviceRadiusKm: provider.serviceRadiusKm,
          verificationStatus: "VERIFIED",
          workStatus: "ONLINE_AVAILABLE",
          ratingAverage: 0,
          available: true,
          latitude: provider.latitude,
          longitude: provider.longitude,
        },
      });

      await syncProviderCatalogLinks(provider.id, provider.skills);

      await prisma.providerWallet.upsert({
        where: { providerId: provider.id },
        create: {
          providerId: provider.id,
          availableCredits: 5_000,
          reservedCredits: 0,
        },
        update: {},
      });
    }

    for (const service of services) {
      const { jobTypeCode, ...serviceData } = service;
      await prisma.providerService.upsert({
        where: { id: service.id },
        create: {
          ...serviceData,
          ...(jobTypeIdByCode.get(jobTypeCode)
            ? { jobTypeId: jobTypeIdByCode.get(jobTypeCode) }
            : {}),
        },
        update: {
          name: service.name,
          description: service.description,
          priceRsd: service.priceRsd,
          active: true,
          ...(jobTypeIdByCode.get(jobTypeCode)
            ? { jobTypeId: jobTypeIdByCode.get(jobTypeCode) }
            : {}),
        },
      });
    }

    console.log(`Seeded ${providers.length} local providers and ${services.length} services.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
