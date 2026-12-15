import { prisma } from "./client.js";

export async function findReservationByRequestId(requestId: string) {
  return prisma.paymentReservation.findUnique({ where: { requestId } });
}

export async function createReservation(requestId: string, amount: number) {
  return prisma.paymentReservation.create({
    data: {
      requestId,
      amount,
      currency: "RSD",
      status: "AUTHORIZED",
      authorizedAt: new Date()
    }
  });
}

export async function captureReservation(requestId: string) {
  return prisma.paymentReservation.update({
    where: { requestId },
    data: { status: "CAPTURED", capturedAt: new Date() }
  });
}
