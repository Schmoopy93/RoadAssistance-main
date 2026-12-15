import type { Server } from "socket.io";
import { etaFromDistanceKm, haversineKm, roundKm } from "../../domain/geo.js";
import { getStore } from "../../infrastructure/store.js";

export function registerTrackingGateway(io: Server): void {
  io.on("connection", (socket) => {
    socket.on("tracking.subscribe", async (payload: { requestId: string }) => {
      const store = await getStore();
      const record = await store.findRequestById(payload?.requestId);
      if (!record || !record.providerId) {
        socket.emit("tracking.error", { error: "Request tracking not available" });
        return;
      }
      socket.join(`request:${record.id}`);

      const provider = await store.findProviderById(record.providerId);
      if (provider) {
        const distanceKm = haversineKm(
          provider.latitude,
          provider.longitude,
          Number(record.latitude),
          Number(record.longitude)
        );
        const etaMinutes = etaFromDistanceKm(distanceKm, record.status);
        socket.emit("tracking.location", {
          requestId: record.id,
          providerLocation: { latitude: provider.latitude, longitude: provider.longitude },
          distanceKm: roundKm(distanceKm),
          etaMinutes,
          status: record.status,
          updatedAt: new Date().toISOString(),
        });
      }
    });

    socket.on("tracking.location", async (payload: {
      requestId: string;
      latitude: number;
      longitude: number;
      heading?: number;
    }) => {
      const store = await getStore();
      const record = await store.findRequestById(payload?.requestId);
      if (!record || record.status === "COMPLETED" || record.status === "CANCELLED" || !record.providerId) {
        return;
      }
      if (!Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude)) return;

      await store.updateProvider(record.providerId, {
        latitude: payload.latitude,
        longitude: payload.longitude,
      });

      const distanceKm = haversineKm(
        payload.latitude,
        payload.longitude,
        Number(record.latitude),
        Number(record.longitude)
      );
      const etaMinutes = etaFromDistanceKm(distanceKm, record.status);

      if (record.etaMinutes !== etaMinutes) {
        await store.updateRequest(record.id, { etaMinutes });
      }

      io.to(`request:${record.id}`).emit("tracking.location", {
        requestId: record.id,
        providerLocation: { latitude: payload.latitude, longitude: payload.longitude },
        heading: payload.heading,
        distanceKm: roundKm(distanceKm),
        etaMinutes,
        status: record.status,
        updatedAt: new Date().toISOString(),
      });
    });
  });
}
