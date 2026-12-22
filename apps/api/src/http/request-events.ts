import type { Server } from "socket.io";
import { canAcceptCategory } from "../domain/provider-fleet.service.js";
import { haversineKm } from "../domain/geo.js";
import { getStore, type StoredRequest } from "../infrastructure/store.js";

export async function emitRequestEvent(
  io: Server,
  record: StoredRequest,
  event: string,
  payload: unknown,
  options: { includeEligibleProviders?: boolean; providerIds?: string[] } = {}
) {
  const rooms = new Set<string>([
    `request:${record.id}`,
    `customer:${record.customerId}`,
    "admins",
  ]);

  if (record.providerId) rooms.add(`provider:${record.providerId}`);
  for (const providerId of options.providerIds ?? []) {
    rooms.add(`provider:${providerId}`);
  }

  if (options.includeEligibleProviders) {
    const store = await getStore();
    const providers = await store.findVerifiedAvailableProviders();
    for (const provider of providers) {
      if (record.providerId && record.providerId !== provider.id) continue;
      if (!canAcceptCategory(provider, record.category)) continue;
      const distance = haversineKm(
        provider.latitude,
        provider.longitude,
        Number(record.latitude),
        Number(record.longitude)
      );
      if (distance <= provider.serviceRadiusKm) rooms.add(`provider:${provider.id}`);
    }
  }

  io.to([...rooms]).emit(event, payload);
}
