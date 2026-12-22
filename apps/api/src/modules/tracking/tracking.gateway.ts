import type { Server } from "socket.io";
import { estimateRoute } from "../../domain/routing.service.js";
import {
  getProviderLocationMeta,
  setProviderLocationMeta,
} from "../../domain/provider-location-meta.js";
import { resolveProviderSession } from "../../domain/provider-auth.service.js";
import { getStore } from "../../infrastructure/store.js";
import { authorizeRequestAccess } from "../../http/request-access.js";
import { isAdminRequest } from "../../http/admin-auth.js";
import type { Request } from "express";
import { resolveSession } from "../../domain/auth.service.js";
import type { Socket } from "socket.io";

function cookieValue(cookieHeader: string | undefined, name: string) {
  return cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

async function joinIdentityRooms(socket: Socket) {
  const headers = socket.request.headers;
  const rooms = [...socket.rooms].filter((room) =>
    room.startsWith("provider:") || room.startsWith("customer:") || room === "admins"
  );
  for (const room of rooms) socket.leave(room);

  const providerToken = typeof socket.handshake.auth?.providerToken === "string"
    ? socket.handshake.auth.providerToken
    : typeof headers["x-provider-token"] === "string"
      ? headers["x-provider-token"]
      : undefined;
  try {
    const provider = await resolveProviderSession(headers.cookie, providerToken);
    socket.join(`provider:${provider.id}`);
  } catch {
    // Socket nije prijavljen kao majstor.
  }

  const customerToken =
    typeof socket.handshake.auth?.customerToken === "string"
      ? socket.handshake.auth.customerToken
      : cookieValue(headers.cookie, "customer_session")
        ?? (headers.authorization?.startsWith("Bearer ")
          ? headers.authorization.slice("Bearer ".length).trim()
          : undefined);
  if (customerToken) {
    try {
      const customer = await resolveSession(decodeURIComponent(customerToken));
      socket.join(`customer:${customer.id}`);
    } catch {
      // Socket nije prijavljen kao klijent.
    }
  }

  const adminHeader = headers["x-catalog-admin-key"];
  const adminKey = typeof socket.handshake.auth?.adminKey === "string"
    ? socket.handshake.auth.adminKey
    : Array.isArray(adminHeader) ? adminHeader[0] : adminHeader;
  if (
    process.env.CATALOG_ADMIN_KEY?.trim()
    && adminKey
    && isAdminRequest({
      header: (name: string) => name.toLowerCase() === "x-catalog-admin-key" ? adminKey : undefined,
    } as Request)
  ) {
    socket.join("admins");
  }
}

export function registerTrackingGateway(io: Server): void {
  io.on("connection", (socket) => {
    void joinIdentityRooms(socket);
    socket.on("session.identify", () => {
      void joinIdentityRooms(socket);
    });

    socket.on("tracking.subscribe", async (payload: { requestId: string }) => {
      const store = await getStore();
      const record = await store.findRequestById(payload?.requestId);
      if (!record) {
        socket.emit("tracking.error", { error: "Request tracking not available" });
        return;
      }
      const headers = socket.request.headers;
      const adminHeader = headers["x-catalog-admin-key"];
      const access = await authorizeRequestAccess(
        {
          cookie: headers.cookie,
          authorization:
            typeof socket.handshake.auth?.customerToken === "string"
              ? `Bearer ${socket.handshake.auth.customerToken}`
              : headers.authorization,
          providerToken:
            typeof socket.handshake.auth?.providerToken === "string"
              ? socket.handshake.auth.providerToken
              : typeof headers["x-provider-token"] === "string"
                ? headers["x-provider-token"]
                : undefined,
          admin:
            Boolean(process.env.CATALOG_ADMIN_KEY?.trim()) &&
            Boolean(adminHeader) &&
            isAdminRequest({
              header: (name: string) =>
                name.toLowerCase() === "x-catalog-admin-key"
                  ? Array.isArray(adminHeader)
                    ? adminHeader[0]
                    : adminHeader
                  : undefined,
            } as Request),
        },
        record
      );
      if (!access.allowed) {
        socket.emit("tracking.error", { error: access.status === 401 ? "Unauthorized" : "Forbidden" });
        return;
      }
      socket.join(`request:${record.id}`);
      if (!record.providerId) return;
      if (record.scheduledAt) {
        socket.emit("tracking.error", {
          error: "Zakazani termini nemaju live praćenje.",
          code: "SCHEDULED_NO_TRACKING",
        });
        return;
      }
      const provider = await store.findProviderById(record.providerId);
      if (provider) {
        const route = await estimateRoute(
          provider.latitude,
          provider.longitude,
          Number(record.latitude),
          Number(record.longitude),
          record.status
        );
        const meta = getProviderLocationMeta(provider.id);
        socket.emit("tracking.location", {
          requestId: record.id,
          providerLocation: { latitude: provider.latitude, longitude: provider.longitude },
          heading: meta?.heading,
          distanceKm: route.distanceKm,
          etaMinutes: route.etaMinutes,
          routeGeometry: route.geometry,
          routeSource: route.source,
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
        const providerToken = typeof socket.handshake.auth?.providerToken === "string"
          ? socket.handshake.auth.providerToken
          : undefined;
        sessionProvider = await resolveProviderSession(socket.request.headers.cookie, providerToken);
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

      const route = await estimateRoute(
        payload.latitude,
        payload.longitude,
        Number(record.latitude),
        Number(record.longitude),
        record.status
      );
      const etaMinutes = route.etaMinutes;

      if (record.etaMinutes !== etaMinutes) {
        await store.updateRequest(record.id, { etaMinutes });
      }

      io.to(`request:${record.id}`).emit("tracking.location", {
        requestId: record.id,
        providerLocation: { latitude: payload.latitude, longitude: payload.longitude },
        heading,
        distanceKm: route.distanceKm,
        etaMinutes,
        routeGeometry: route.geometry,
        routeSource: route.source,
        status: record.status,
        updatedAt: meta.updatedAt.toISOString(),
      });
    });
  });
}
