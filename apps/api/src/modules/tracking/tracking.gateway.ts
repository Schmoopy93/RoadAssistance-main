import type { Server } from "socket.io";
import { etaFromDistanceKm, haversineKm, roundKm } from "../../domain/geo.js";
import {
  getProviderLocationMeta,
  setProviderLocationMeta,
} from "../../domain/provider-location-meta.js";
import { resolveProviderSession } from "../../domain/provider-auth.service.js";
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
      if (record.scheduledAt) {
        socket.emit("tracking.error", {
          error: "Zakazani termini nemaju live praćenje.",
          code: "SCHEDULED_NO_TRACKING",
        });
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
        const meta = getProviderLocationMeta(provider.id);
        socket.emit("tracking.location", {
          requestId: record.id,
          providerLocation: { latitude: provider.latitude, longitude: provider.longitude },
          heading: meta?.heading,
          distanceKm: roundKm(distanceKm),
          etaMinutes,
          status: record.status,
          updatedAt: (meta?.updatedAt ?? new Date()).toISOString(),
        });
      }
    });

    socket.on("tracking.location", async (payload: {
      requestId: string;
      latitude: number;
      longitude: number;
      heading?: number;
    }) => {
      let sessionProvider;
      try {
        sessionProvider = await resolveProviderSession(socket.request.headers.cookie);
      } catch {
        socket.emit("tracking.error", { error: "Unauthorized" });
        return;
      }

      const store = await getStore();
      const record = await store.findRequestById(payload?.requestId);
      if (!record || record.status === "COMPLETED" || record.status === "CANCELLED" || !record.providerId) {
        return;
      }
      if (record.scheduledAt) {
        socket.emit("tracking.error", {
          error: "Zakazani termini nemaju live praćenje.",
          code: "SCHEDULED_NO_TRACKING",
        });
        return;
      }
      if (record.providerId !== sessionProvider.id) {
        socket.emit("tracking.error", { error: "Forbidden" });
        return;
      }
      if (!Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude)) return;

      const heading =
        typeof payload.heading === "number" && Number.isFinite(payload.heading)
          ? payload.heading
          : undefined;

      await store.updateProvider(record.providerId, {
        latitude: payload.latitude,
        longitude: payload.longitude,
      });
      const meta = setProviderLocationMeta(record.providerId, { heading });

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
        heading,
        distanceKm: roundKm(distanceKm),
        etaMinutes,
        status: record.status,
        updatedAt: meta.updatedAt.toISOString(),
      });
    });
  });
}
