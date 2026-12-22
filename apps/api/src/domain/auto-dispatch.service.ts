import type { Server } from "socket.io";
import { getStore, type StoredProvider, type StoredRequest } from "../infrastructure/store.js";
import { canAcceptCategory, transitionWorkStatus } from "./provider-fleet.service.js";
import { clearCompletionPin, generateCompletionPin, rememberCompletionPin } from "./completion-pin.service.js";
import { transition } from "./request-state-machine.js";
import * as wallet from "./wallet.service.js";
import { emitRequestEvent } from "../http/request-events.js";
import {
  getMonthlyRequestAllowance,
  recordRequestAcceptance,
  withProviderAcceptanceLock,
} from "./subscription-plan.service.js";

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
  await wallet.reserve(provider.id, requestId, quoteAmount);
}

export function isAutoDispatchEnabled(): boolean {
  if (process.env.NODE_ENV === "test") return false;
  if (process.env.AUTO_DISPATCH === "true") return true;
  if (process.env.NODE_ENV === "production") return false;
  return process.env.AUTO_DISPATCH !== "false";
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
      const failed = await (await getStore()).findRequestById(requestId);
      if (failed) {
        await emitRequestEvent(io, failed, "request.matching_failed", {
          requestId,
          reason: (error as Error).message,
        });
      }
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

  const candidates = (await store.findVerifiedAvailableProviders()).filter((candidate) =>
    canAcceptCategory(candidate, record.category)
  );
  const allowances = await Promise.all(candidates.map((candidate) => getMonthlyRequestAllowance(candidate.id)));
  const eligible = candidates.filter((_, index) => !allowances[index].reached);
  let provider: StoredProvider | null = null;
  let assigned: StoredRequest | null = null;
  const acceptedPin: { value: ReturnType<typeof generateCompletionPin> | null } = { value: null };
  const remaining = [...eligible];
  while (remaining.length > 0 && !assigned) {
    const candidate = pickNearestEligibleProvider(record, remaining);
    if (!candidate) break;
    remaining.splice(remaining.indexOf(candidate), 1);
    let limitReached = false;
    let alreadyAssigned = false;
    const result = await withProviderAcceptanceLock(candidate.id, async () => {
      const allowance = await getMonthlyRequestAllowance(candidate.id);
      if (allowance.reached) {
        limitReached = true;
        return null;
      }
      try {
        await ensureCredits(candidate, requestId, quoteAmount);
      } catch {
        return null;
      }

      acceptedPin.value = generateCompletionPin(requestId);
      rememberCompletionPin(requestId, acceptedPin.value.pin);
      const tx = transition("MATCHING", "PROVIDER_ACCEPTED");
      const assignment = await store.tryAssignProvider(requestId, candidate.id, {
        status: tx.newStatus,
        completionPinHash: acceptedPin.value.pinHash,
        completionPinExpiresAt: acceptedPin.value.expiresAt,
      });

      if (!assignment) {
        clearCompletionPin(requestId);
        await wallet.refund(candidate.id, requestId, quoteAmount).catch(() => undefined);
        alreadyAssigned = true;
        return null;
      }
      await recordRequestAcceptance(candidate.id, requestId);
      return assignment;
    });
    if (result) {
      provider = candidate;
      assigned = result;
    } else if (alreadyAssigned) {
      return null;
    } else if (!limitReached) {
      continue;
    }
  }

  if (!assigned || !provider) {
    await emitRequestEvent(io, record, "request.matching_failed", {
      requestId,
      reason: "NO_ELIGIBLE_PROVIDERS",
    });
    return null;
  }

  await store.updateProvider(provider.id, {
    workStatus: transitionWorkStatus(provider.workStatus, "EN_ROUTE", "job"),
  });

  io.to(`request:${requestId}`).emit("request.accepted", {
    requestId,
    providerId: provider.id,
    providerName: provider.name,
    providerRating: provider.ratingAverage,
    etaMinutes: record.etaMinutes,
    completionPin: acceptedPin.value?.pin ?? null,
    status: assigned.status,
  });

  io.to(`request:${requestId}`).emit("tracking.location", {
    requestId,
    providerLocation: {
      latitude: provider.latitude,
      longitude: provider.longitude,
    },
    providerName: provider.name,
    distanceKm: distanceKm(provider, {
      latitude: Number(record.latitude),
      longitude: Number(record.longitude),
    }),
    etaMinutes: record.etaMinutes,
    status: assigned.status,
    updatedAt: new Date().toISOString(),
  });

  return assigned;
}
