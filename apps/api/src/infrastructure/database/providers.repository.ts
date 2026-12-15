import type { VerificationStatus } from "../../generated/prisma/client.js";
import { prisma } from "./client.js";

export async function findProviderById(id: string) {
  return prisma.providerProfile.findUnique({ where: { id }, include: { user: true } });
}

export async function findVerifiedAvailableProviders() {
  return prisma.providerProfile.findMany({
    where: { verificationStatus: "VERIFIED", available: true },
    include: { user: true }
  });
}

export async function updateProviderVerification(id: string, status: VerificationStatus) {
  return prisma.providerProfile.update({
    where: { id },
    data: { verificationStatus: status }
  });
}

export async function setProviderAvailability(id: string, available: boolean) {
  return prisma.providerProfile.update({ where: { id }, data: { available } });
}
