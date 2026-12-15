import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./apps/api/src/generated/prisma/client.ts";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

try {
  const testUser = await prisma.user.findUnique({
    where: { phone: "+381609999875" },
    include: { providerProfile: true },
  });
  const testProviderId = testUser?.providerProfile?.id;

  const pendingRequests = await prisma.roadsideRequest.findMany({
    where: {
      category: "Zamena gume",
      status: "MATCHING",
      createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
    },
    select: { id: true },
  });
  const pendingRequestIds = pendingRequests.map((request) => request.id);

  await prisma.providerOffer.deleteMany({ where: { requestId: { in: pendingRequestIds } } });
  await prisma.roadsideRequest.deleteMany({ where: { id: { in: pendingRequestIds } } });

  if (testProviderId) {
    await prisma.providerService.deleteMany({ where: { providerId: testProviderId } });
    await prisma.providerSession.deleteMany({ where: { providerId: testProviderId } });
    await prisma.providerWallet.deleteMany({ where: { providerId: testProviderId } });
    await prisma.providerProfile.deleteMany({ where: { id: testProviderId } });
  }
  if (testUser) {
    await prisma.user.deleteMany({ where: { id: testUser.id } });
  }

  console.log("Removed offer workflow test data.");
} finally {
  await prisma.$disconnect();
}
