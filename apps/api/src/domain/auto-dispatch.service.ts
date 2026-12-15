import type { Server } from "socket.io";
import { getStore, type StoredProvider, type StoredRequest } from "../infrastructure/store.js";
import { canAcceptCategory, transitionWorkStatus } from "./provider-fleet.service.js";
import { generateCompletionPin, rememberCompletionPin } from "./completion-pin.service.js";
import { transition, isTerminal, type AssistanceRequestStatus } from "./request-state-machine.js";
import * as wallet from "./wallet.service.js";

const DEFAULT_DELAY_MS = 2_500;

function distanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function pickNearestEligibleProvider(
  request: StoredRequest,
  providers: StoredProvider[]
): StoredProvider | null {
  return [...providers]
    .filter((provider) => distanceKm(request, provider) <= provider.serviceRadiusKm)
    .sort((left, right) => {
      const distanceDifference =
        distanceKm(request, left) - distanceKm(request, right);
      if (distanceDifference !== 0) return distanceDifference;

      const registrationDifference =
        (right.createdAt?.getTime() ?? 0) - (left.createdAt?.getTime() ?? 0);
      if (registrationDifference !== 0) return registrationDifference;

      return left.id.localeCompare(right.id);
    })[0] ?? null;
}

async function ensureCredits(provider: StoredProvider, requestId: string, quoteAmount: number) {
  await wallet.grantWelcomeBonus(provider.id).catch(() => undefined);
  try {
    await wallet.reserve(provider.id, requestId, quoteAmount);
  } catch (error) {
    if (!(error instanceof wallet.InsufficientCreditsError)) throw error;
    await wallet.topup(
      provider.id,
      Math.max(5_000, quoteAmount),
      `auto-topup:${requestId}:${provider.id}`,
      "Auto top-up for dispatch"
    );
    await wallet.reserve(provider.id, requestId, quoteAmount);
  }
}

export function isAutoDispatchEnabled(): boolean {
  if (process.env.NODE_ENV === "test") return false;
  if (process.env.AUTO_DISPATCH === "false") return false;
  return true;
}

export function scheduleAutoDispatch(
  requestId: string,
  quoteAmount: number,
  io: Server,
  delayMs = DEFAULT_DELAY_MS
): void {
  if (!isAutoDispatchEnabled()) return;

  setTimeout(async () => {
    try {
      await dispatchNearestProvider(requestId, quoteAmount, io);
    } catch (error) {
      console.warn(
        `[auto-dispatch] Failed for ${requestId}:`,
        (error as Error).message
      );
      io.emit("request.matching_failed", {
        requestId,
        reason: (error as Error).message,
      });
    }
  }, delayMs);
}

export async function dispatchNearestProvider(
  requestId: string,
  quoteAmount: number,
  io: Server
): Promise<StoredRequest | null> {
  const store = await getStore();
  const record = await store.findRequestById(requestId);
  if (!record || record.status !== "MATCHING") return null;

  const eligible = (await store.findVerifiedAvailableProviders()).filter((candidate) =>
    canAcceptCategory(candidate, record.category)
  );
  const provider = pickNearestEligibleProvider(record, eligible);
  if (!provider) {
    io.emit("request.matching_failed", {
      requestId,
      reason: "NO_ELIGIBLE_PROVIDERS",
    });
    return null;
  }

  await ensureCredits(provider, requestId, quoteAmount);

  const pin = generateCompletionPin(requestId);
  rememberCompletionPin(requestId, pin.pin);
  const tx = transition("MATCHING", "PROVIDER_ACCEPTED");
  const assigned = await store.tryAssignProvider(requestId, provider.id, {
    status: tx.newStatus,
    completionPinHash: pin.pinHash,
    completionPinExpiresAt: pin.expiresAt,
  });

  if (!assigned) {
    await wallet.refund(provider.id, requestId, quoteAmount).catch(() => undefined);
    return null;
  }

  await store.updateProvider(provider.id, {
    workStatus: transitionWorkStatus(provider.workStatus, "EN_ROUTE", "job"),
  });

  io.emit("request.accepted", {
    requestId,
    providerId: provider.id,
    providerName: provider.name,
    providerRating: provider.ratingAverage,
    etaMinutes: record.etaMinutes,
    completionPin: pin.pin,
    status: assigned.status,
  });

  setTimeout(async () => {
    const current = await store.findRequestById(requestId);
    if (!current || isTerminal(current.status as AssistanceRequestStatus)) return;
    if (current.status !== "ASSIGNED") return;
    await store.updateRequest(requestId, { status: "EN_ROUTE" });
    io.to(`request:${requestId}`).emit("request.en_route", { requestId });
  }, 1_000);

  let tick = 0;
  const interval = setInterval(async () => {
    tick += 1;
    const current = await store.findRequestById(requestId);
    if (!current || isTerminal(current.status as AssistanceRequestStatus)) {
      clearInterval(interval);
      return;
    }
    io.to(`request:${requestId}`).emit("tracking.location", {
      requestId,
      providerLocation: {
        latitude: provider.latitude + (Math.random() - 0.5) * 0.008 * tick,
        longitude: provider.longitude + (Math.random() - 0.5) * 0.008 * tick,
      },
      providerName: provider.name,
      etaMinutes: Math.max(1, record.etaMinutes - tick * 2),
      status: current.status,
      updatedAt: new Date().toISOString(),
    });
    if (tick >= 12) clearInterval(interval);
  }, 4_000);

  return assigned;
}
