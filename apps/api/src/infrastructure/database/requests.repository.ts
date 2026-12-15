import type { RequestStatus } from "../../generated/prisma/client.js";
import { prisma } from "./client.js";

export interface CreateRequestData {
  customerId: string;
  category: string;
  description?: string;
  latitude: number;
  longitude: number;
  quoteAmount: number;
  etaMinutes: number;
}

export async function createRequest(data: CreateRequestData) {
  return prisma.roadsideRequest.create({
    data: {
      customerId: data.customerId,
      category: data.category,
      description: data.description,
      latitude: data.latitude,
      longitude: data.longitude,
      quoteAmount: data.quoteAmount,
      currency: "RSD",
      etaMinutes: data.etaMinutes,
      status: "MATCHING"
    }
  });
}

export async function findRequestById(id: string) {
  return prisma.roadsideRequest.findUnique({ where: { id } });
}

export async function updateRequestStatus(
  id: string,
  status: RequestStatus,
  extra?: { providerId?: string }
) {
  return prisma.roadsideRequest.update({
    where: { id },
    data: { status, ...extra }
  });
}

export async function completeRequest(id: string) {
  return prisma.roadsideRequest.update({
    where: { id },
    data: { status: "COMPLETED" }
  });
}

export async function linkPaymentReservation(requestId: string, reservationId: string) {
  // stored on the reservation itself; no direct FK on request — nothing to do here
  // kept for future use if schema adds paymentReservationId column
  void reservationId;
  void requestId;
}
