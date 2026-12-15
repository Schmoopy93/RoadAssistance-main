import type { Request, Response, Router } from "express";
import type { Server } from "socket.io";
import { getStore } from "../../infrastructure/store.js";
import {
  AccountBlockedError,
  UserNotFoundError,
  assertCanCreateCashRequest,
} from "../../domain/auth.service.js";
import { getPriceQuote } from "../../domain/pricing.service.js";
import {
  ProviderCategoryNotAllowedError,
  ProviderNotAvailableError,
  ProviderNotVerifiedError,
  assertCanAcceptRequest,
  canAcceptCategory,
  transitionWorkStatus,
} from "../../domain/provider-fleet.service.js";
import {
  ExpiredCompletionPinError,
  InvalidCompletionPinError,
  assertValidCompletionPin,
  generateCompletionPin,
} from "../../domain/completion-pin.service.js";
import {
  transition,
  isTerminal,
  InvalidTransitionError,
  type AssistanceRequestStatus,
} from "../../domain/request-state-machine.js";
import * as wallet from "../../domain/wallet.service.js";
import { acceptSchema, completionSchema, requestSchema } from "../schemas.js";

const DEMO_CUSTOMER_ID =
  process.env.DEMO_CUSTOMER_ID ||
  "00000000-0000-4000-8000-000000000001";
const MATCHING_TIMEOUT_MS = 30_000;

function scheduleMatchingTimeout(requestId: string, io: Server): void {
  setTimeout(async () => {
    const store = await getStore();
    const record = await store.findRequestById(requestId);
    if (!record || record.status !== "MATCHING") return;
    try {
      const tx = transition("MATCHING", "CANCELLED_BY_SYSTEM");
      await store.updateRequest(requestId, { status: tx.newStatus });
      io.emit("request.cancelled", {
        requestId,
        reason: "MATCHING_TIMEOUT",
      });
    } catch {
      // Request already left MATCHING.
    }
  }, MATCHING_TIMEOUT_MS);
}

// ─── Demo simulation ──────────────────────────────────────────────────────────

function scheduleProviderSimulation(requestId: string, quoteAmount: number, io: Server): void {
  const delay = 3000 + Math.random() * 4000;
  setTimeout(async () => {
    const store = await getStore();
    const record = await store.findRequestById(requestId);
    if (!record || record.status !== "MATCHING") return;

    const providers = (await store.findVerifiedAvailableProviders()).filter(
      (candidate) => canAcceptCategory(candidate, record.category)
    );
    if (providers.length === 0) return;

    const provider = providers[Math.floor(Math.random() * providers.length)];

    try {
      await wallet.grantWelcomeBonus(provider.userId);
      await wallet.reserve(provider.userId, requestId, quoteAmount);
    } catch (error) {
      console.warn(
        `[request] Unable to reserve credits for ${requestId}:`,
        (error as Error).message
      );
      return;
    }

    const pin = generateCompletionPin(requestId);
    const tx = transition("MATCHING", "PROVIDER_ACCEPTED");
    const assigned = await store.tryAssignProvider(requestId, provider.id, {
      status: tx.newStatus,
      completionPinHash: pin.pinHash,
      completionPinExpiresAt: pin.expiresAt,
    });
    if (!assigned) {
      await wallet.refund(provider.userId, requestId, quoteAmount).catch(() => undefined);
      return;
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
    });

    // Simulate EN_ROUTE after 1s
    setTimeout(async () => {
      const r = await store.findRequestById(requestId);
      if (!r || isTerminal(r.status as AssistanceRequestStatus)) return;
      await store.updateRequest(requestId, { status: "EN_ROUTE" });
    }, 1000);

    // Simulate location ticks
    let tick = 0;
    const interval = setInterval(async () => {
      tick++;
      const current = await store.findRequestById(requestId);
      if (!current || isTerminal(current.status as AssistanceRequestStatus)) {
        clearInterval(interval);
        return;
      }
      io.to(`request:${requestId}`).emit("tracking.location", {
        requestId,
        providerLocation: {
          latitude: provider.latitude + (Math.random() - 0.5) * 0.01 * tick,
          longitude: provider.longitude + (Math.random() - 0.5) * 0.01 * tick,
        },
        providerName: provider.name,
        etaMinutes: Math.max(1, record.etaMinutes - tick * 2),
        status: current.status,
        updatedAt: new Date().toISOString(),
      });
      if (tick >= 10) clearInterval(interval);
    }, 5000);
  }, delay);
}

// ─── Routes ───────────────────────────────────────────────────────────────────

export function registerRequestRoutes(router: Router, io: Server): void {

  // POST /api/v1/requests — create new request
  router.post("/api/v1/requests", async (req: Request, res: Response) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request input", details: parsed.error.flatten() });
    }

    const { category, description, location, customerId } = parsed.data;
    const resolvedCustomerId = customerId ?? DEMO_CUSTOMER_ID;

    if (customerId) {
      try {
        await assertCanCreateCashRequest(customerId);
      } catch (error) {
        if (error instanceof AccountBlockedError) {
          return res.status(403).json({ error: error.message });
        }
        if (error instanceof UserNotFoundError) {
          return res.status(404).json({ error: error.message });
        }
        throw error;
      }
    }

    let breakdown;
    try {
      ({ breakdown } = getPriceQuote(category, location.latitude, location.longitude));
    } catch (error) {
      if (error instanceof Error && error.name === "UnknownInterventionCodeError") {
        return res.status(422).json({ error: error.message });
      }
      throw error;
    }

    const matchingExpiresAt = new Date(Date.now() + MATCHING_TIMEOUT_MS);
    const store = await getStore();
    const record = await store.createRequest({
      customerId: resolvedCustomerId,
      category,
      description,
      latitude: location.latitude,
      longitude: location.longitude,
      quoteAmount: breakdown.totalRsd,
      currency: "RSD",
      etaMinutes: breakdown.etaMinutes,
      status: "MATCHING",
      matchingExpiresAt,
    });

    const eligible = await store.findVerifiedAvailableProviders();
    io.emit("request.created", {
      requestId: record.id,
      category: record.category,
      location: { latitude: record.latitude, longitude: record.longitude },
      quote: { amount: breakdown.totalRsd, currency: "RSD", etaMinutes: breakdown.etaMinutes },
      eligibleProviderCount: eligible.length,
    });

    scheduleMatchingTimeout(record.id, io);
    if (
      process.env.NODE_ENV !== "test" &&
      (!process.env.DATABASE_URL || process.env.DEMO_SIMULATE === "true")
    ) {
      scheduleProviderSimulation(record.id, breakdown.totalRsd, io);
    }

    return res.status(201).json({
      id: record.id,
      status: record.status,
      quote: { amount: breakdown.totalRsd, currency: "RSD", etaMinutes: breakdown.etaMinutes },
      breakdown: {
        zone: breakdown.zone,
        isNight: breakdown.isNight,
        surchargeNote: breakdown.surchargeNote ?? null,
      },
      expiresAt: matchingExpiresAt.toISOString(),
    });
  });

  // GET /api/v1/requests/:id
  router.get("/api/v1/requests/:id", async (req: Request, res: Response) => {
    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record) return res.status(404).json({ error: "Request not found" });
    return res.json(record);
  });

  // POST /api/v1/requests/:id/accept — provider manually accepts
  router.post("/api/v1/requests/:id/accept", async (req: Request, res: Response) => {
    const parsed = acceptSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid acceptance input", details: parsed.error.flatten() });
    }

    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record) return res.status(404).json({ error: "Request not found" });

    try {
      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_ACCEPTED");

      const provider = await store.findProviderById(parsed.data.providerId);
      if (!provider) return res.status(404).json({ error: "Provider not found" });
      try {
        assertCanAcceptRequest(provider, record.category);
      } catch (error) {
        if (
          error instanceof ProviderNotVerifiedError ||
          error instanceof ProviderNotAvailableError ||
          error instanceof ProviderCategoryNotAllowedError
        ) {
          return res.status(403).json({ error: error.message });
        }
        throw error;
      }

      try {
        await wallet.grantWelcomeBonus(provider.userId);
        await wallet.reserve(provider.userId, record.id, record.quoteAmount);
      } catch (e) {
        if (e instanceof wallet.InsufficientCreditsError) {
          return res.status(402).json({ error: e.message });
        }
        throw e;
      }

      const pin = generateCompletionPin(record.id);
      const assigned = await store.tryAssignProvider(record.id, provider.id, {
        status: tx.newStatus,
        completionPinHash: pin.pinHash,
        completionPinExpiresAt: pin.expiresAt,
      });
      if (!assigned) {
        await wallet.refund(provider.userId, record.id, record.quoteAmount).catch(() => undefined);
        return res.status(409).json({ error: "Request already assigned" });
      }

      await store.updateProvider(provider.id, {
        workStatus: transitionWorkStatus(provider.workStatus, "EN_ROUTE", "job"),
      });

      io.emit("request.accepted", {
        requestId: record.id,
        providerId: provider.id,
        providerName: provider.name,
        providerRating: provider.ratingAverage,
        etaMinutes: record.etaMinutes,
        completionPin: pin.pin,
      });

      return res.json({
        id: record.id,
        status: assigned.status,
        completionPin: pin.pin,
        completionPinExpiresAt: pin.expiresAt.toISOString(),
      });
    } catch (e) {
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/en-route — provider marks themselves en route
  router.post("/api/v1/requests/:id/en-route", async (req: Request, res: Response) => {
    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record) return res.status(404).json({ error: "Request not found" });

    try {
      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_EN_ROUTE");
      await store.updateRequest(record.id, { status: tx.newStatus });
      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);
        if (provider && provider.workStatus !== "EN_ROUTE") {
          await store.updateProvider(provider.id, {
            workStatus: transitionWorkStatus(provider.workStatus, "EN_ROUTE", "job"),
          });
        }
      }
      io.to(`request:${record.id}`).emit("request.en_route", { requestId: record.id });
      return res.json({ id: record.id, status: tx.newStatus });
    } catch (e) {
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/on-site — provider marks arrival
  router.post("/api/v1/requests/:id/on-site", async (req: Request, res: Response) => {
    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record) return res.status(404).json({ error: "Request not found" });

    try {
      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_ON_SITE");
      await store.updateRequest(record.id, { status: tx.newStatus });
      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);
        if (provider) {
          await store.updateProvider(provider.id, {
            workStatus: transitionWorkStatus(provider.workStatus, "ON_SITE", "job"),
          });
        }
      }
      io.to(`request:${record.id}`).emit("request.on_site", { requestId: record.id });
      return res.json({ id: record.id, status: tx.newStatus });
    } catch (e) {
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/complete — PIN confirmation
  router.post("/api/v1/requests/:id/complete", async (req: Request, res: Response) => {
    const parsed = completionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid completion input", details: parsed.error.flatten() });
    }

    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record) return res.status(404).json({ error: "Request not found" });

    try {
      assertValidCompletionPin(
        record.id,
        parsed.data.pin,
        record.completionPinHash,
        record.completionPinExpiresAt
      );
    } catch (error) {
      if (
        error instanceof InvalidCompletionPinError ||
        error instanceof ExpiredCompletionPinError
      ) {
        return res.status(400).json({ error: error.message });
      }
      throw error;
    }

    try {
      const tx = transition(record.status as AssistanceRequestStatus, "COMPLETION_CONFIRMED");

      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);
        if (provider) {
          await wallet.capture(provider.userId, record.id, record.quoteAmount);
        }
      }

      await store.updateRequest(record.id, { status: tx.newStatus });

      // Payment reservation capture
      const reservation = await store.findReservationByRequestId(record.id);
      if (reservation?.status === "AUTHORIZED") {
        await store.updateReservation(record.id, { status: "CAPTURED", capturedAt: new Date() });
      }

      // Rating
      if (parsed.data.rating && record.providerId) {
        const provider = await store.findProviderById(record.providerId);
        if (provider) {
          await store.createRating({
            requestId: record.id,
            fromUserId: record.customerId,
            toUserId: provider.userId,
            score: parsed.data.rating,
            comment: parsed.data.comment,
          });
        }
      }

      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);
        if (provider) {
          await store.updateProvider(provider.id, {
            workStatus: transitionWorkStatus(provider.workStatus, "ONLINE_AVAILABLE", "job"),
          });
        }
      }

      io.emit("request.completed", { requestId: record.id });
      return res.json({ id: record.id, status: tx.newStatus, capturedAmount: record.quoteAmount });
    } catch (e) {
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/cancel
  router.post("/api/v1/requests/:id/cancel", async (req: Request, res: Response) => {
    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record) return res.status(404).json({ error: "Request not found" });

    try {
      const tx = transition(record.status as AssistanceRequestStatus, "CANCELLED_BY_CUSTOMER");

      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);

        if (provider) {
          if (tx.refundProviderCredits) {
            await wallet.refund(provider.userId, record.id, record.quoteAmount);
          }
          if (tx.applyProviderPenalty) {
            await wallet.penalty(provider.userId, record.id);
          }
          await store.updateProvider(provider.id, {
            workStatus: transitionWorkStatus(provider.workStatus, "ONLINE_AVAILABLE", "job"),
          });
        }
      }

      await store.updateRequest(record.id, { status: tx.newStatus });

      io.emit("request.cancelled", { requestId: record.id });
      return res.json({ id: record.id, status: tx.newStatus });
    } catch (e) {
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });
}
