import type { Server } from "socket.io";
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
    });

    socket.on("tracking.location", async (payload: {
      requestId: string;
      latitude: number;
      longitude: number;
      heading?: number;
    }) => {
      const store = await getStore();
      const record = await store.findRequestById(payload?.requestId);
      if (!record || record.status === "COMPLETED") return;

      io.to(`request:${record.id}`).emit("tracking.location", {
        requestId: record.id,
        providerLocation: { latitude: payload.latitude, longitude: payload.longitude },
        heading: payload.heading,
        etaMinutes: record.etaMinutes,
        status: record.status,
        updatedAt: new Date().toISOString()
      });
    });
  });
}
