import type { Request, Response, Router } from "express";
import { getProviderAvatar } from "../../infrastructure/avatar-store.js";
import type { Server } from "socket.io";
import { getStore } from "../../infrastructure/store.js";
import {
  AccountBlockedError,
  UnauthorizedSessionError,
  UserNotFoundError,
  assertCanCreateCashRequest,
} from "../../domain/auth.service.js";
import { ProviderSessionError } from "../../domain/provider-auth.service.js";
import { getPriceQuote } from "../../domain/pricing.service.js";
import { scheduleAutoDispatch } from "../../domain/auto-dispatch.service.js";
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
  clearCompletionPin,
  generateCompletionPin,
  rememberCompletionPin,
} from "../../domain/completion-pin.service.js";
import {
  transition,
  InvalidTransitionError,
  type AssistanceRequestStatus,
} from "../../domain/request-state-machine.js";
import { etaFromDistanceKm, haversineKm, roundKm } from "../../domain/geo.js";
import { getProviderLocationMeta } from "../../domain/provider-location-meta.js";
import * as wallet from "../../domain/wallet.service.js";
import { acceptSchema, completionSchema, ratingSchema, requestSchema } from "../schemas.js";
import {
  allowDemoCustomer,
  requireCustomer,
  requireProvider,
} from "../../http/session-auth.js";

const DEMO_CUSTOMER_ID =
  process.env.DEMO_CUSTOMER_ID ||
  "00000000-0000-4000-8000-000000000001";
const MATCHING_TIMEOUT_MS = 60_000;

function mapSessionError(error: unknown, res: Response): Response | null {
  if (error instanceof ProviderSessionError || error instanceof UnauthorizedSessionError) {
    return res.status(401).json({ error: error.message });
  }
  return null;
}

/** Solo test: isti nalog kao vozač i majstor ne sme da oceni sam sebe (DB check). */
function resolveRatingFromUserId(customerId: string, providerUserId: string): string {
  if (customerId !== providerUserId) return customerId;
  return DEMO_CUSTOMER_ID;
}

async function persistProviderRating(input: {
  store: Awaited<ReturnType<typeof getStore>>;
  requestId: string;
  customerId: string;
  providerId: string;
  score: number;
  comment?: string;
}): Promise<{
  ratingSaved: boolean;
  ratingAverage: number | null;
  ratingCount: number | null;
  ratingError: string | null;
}> {
  const provider = await input.store.findProviderById(input.providerId);
  if (!provider) {
    return {
      ratingSaved: false,
      ratingAverage: null,
      ratingCount: null,
      ratingError: "Provider not found",
    };
  }

  try {
    await input.store.createRating({
      requestId: input.requestId,
      fromUserId: resolveRatingFromUserId(input.customerId, provider.userId),
      toUserId: provider.userId,
      score: input.score,
      comment: input.comment,
    });
    const ratingCount = await input.store.countRatingsForUser(provider.userId);
    const refreshed = await input.store.findProviderById(provider.id);
    return {
      ratingSaved: true,
      ratingAverage: refreshed?.ratingAverage ?? input.score,
      ratingCount,
      ratingError: null,
    };
  } catch (error) {
    const message = (error as Error).message;
    console.error("[requests] Failed to persist rating:", message);
    return {
      ratingSaved: false,
      ratingAverage: null,
      ratingCount: null,
      ratingError: message,
    };
  }
}

function scheduleMatchingTimeout(requestId: string, io: Server, delayMs = MATCHING_TIMEOUT_MS): void {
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
  }, Math.max(0, delayMs));
}

async function reconcileMatchingTimeouts(io: Server): Promise<void> {
  const store = await getStore();
  const requests = await store.listMatchingRequests();
  for (const request of requests) {
    const remainingMs = request.matchingExpiresAt
      ? request.matchingExpiresAt.getTime() - Date.now()
      : MATCHING_TIMEOUT_MS;
    scheduleMatchingTimeout(request.id, io, remainingMs);
  }
}

// ─── Routes ───────────────────────────────────────────────────────────────────

export function registerRequestRoutes(router: Router, io: Server): void {
  void reconcileMatchingTimeouts(io).catch((error) => {
    const err = error as Error & { code?: string; meta?: unknown };
    console.warn(
      "[requests] Failed to restore matching timeouts:",
      err.code ? `${err.code} ${err.message}`.trim() : err.message || err
    );
  });

  // POST /api/v1/requests — create new request
  router.post("/api/v1/requests", async (req: Request, res: Response) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request input", details: parsed.error.flatten() });
    }

    const { category, description, location, providerId, serviceId } = parsed.data;
    let resolvedCustomerId: string;
    try {
      const customer = await requireCustomer(req);
      await assertCanCreateCashRequest(customer.id);
      resolvedCustomerId = customer.id;
    } catch (error) {
      if (error instanceof UnauthorizedSessionError && allowDemoCustomer()) {
        resolvedCustomerId = DEMO_CUSTOMER_ID;
      } else if (error instanceof AccountBlockedError) {
        return res.status(403).json({ error: error.message });
      } else if (error instanceof UserNotFoundError) {
        return res.status(404).json({ error: error.message });
      } else {
        const mapped = mapSessionError(error, res);
        if (mapped) return mapped;
        throw error;
      }
    }

    const store = await getStore();
    const directProvider = providerId ? await store.findProviderById(providerId) : null;
    const directService = providerId && serviceId
      ? (await store.listProviderServices(providerId)).find((service) =>
          service.id === serviceId && service.active
        )
      : null;

    if (providerId || serviceId) {
      if (!providerId || !serviceId || !directProvider || !directService) {
        return res.status(404).json({ error: "Selected provider or service not found" });
      }
      if (
        directProvider.verificationStatus !== "VERIFIED" ||
        directProvider.workStatus !== "ONLINE_AVAILABLE"
      ) {
        return res.status(409).json({ error: "Selected provider is currently unavailable" });
      }
    }

    let breakdown;
    try {
      if (!directService) {
        ({ breakdown } = getPriceQuote(category, location.latitude, location.longitude));
      }
    } catch (error) {
      if (error instanceof Error && error.name === "UnknownInterventionCodeError") {
        return res.status(422).json({ error: error.message });
      }
      throw error;
    }

    const matchingExpiresAt = new Date(Date.now() + MATCHING_TIMEOUT_MS);
    const quoteAmount = directService?.priceRsd ?? breakdown!.totalRsd;
    const etaMinutes = directProvider
      ? etaFromDistanceKm(haversineKm(
          directProvider.latitude,
          directProvider.longitude,
          location.latitude,
          location.longitude
        ))
      : breakdown!.etaMinutes;
    const record = await store.createRequest({
      customerId: resolvedCustomerId,
      category,
      description,
      latitude: location.latitude,
      longitude: location.longitude,
      providerId: directProvider?.id,
      quoteAmount,
      currency: "RSD",
      etaMinutes,
      status: "MATCHING",
      matchingExpiresAt,
    });

    if (directProvider && directService) {
      const offer = await store.createProviderOffer(record.id, directProvider.id, matchingExpiresAt);
      io.emit("request.offer", {
        offerId: offer.id,
        requestId: record.id,
        providerId: directProvider.id,
        providerName: directProvider.name,
        service: {
          id: directService.id,
          name: directService.name,
          priceRsd: directService.priceRsd,
        },
        location: { latitude: record.latitude, longitude: record.longitude },
        expiresAt: matchingExpiresAt.toISOString(),
      });
      scheduleMatchingTimeout(record.id, io);
      return res.status(201).json({
        id: record.id,
        status: record.status,
        offerId: offer.id,
        providerId: directProvider.id,
        service: directService,
        quote: { amount: quoteAmount, currency: "RSD", etaMinutes },
        expiresAt: matchingExpiresAt.toISOString(),
        autoDispatch: false,
      });
    }

    const eligible = await store.findVerifiedAvailableProviders();
    const eligibleForCategory = eligible.filter((p) => canAcceptCategory(p, category));
    io.emit("request.created", {
      requestId: record.id,
      category: record.category,
      location: { latitude: record.latitude, longitude: record.longitude },
      quote: { amount: quoteAmount, currency: "RSD", etaMinutes },
      eligibleProviderCount: eligibleForCategory.length,
    });

    scheduleMatchingTimeout(record.id, io);
    scheduleAutoDispatch(record.id, breakdown!.totalRsd, io);

    return res.status(201).json({
      id: record.id,
      status: record.status,
      quote: { amount: quoteAmount, currency: "RSD", etaMinutes },
      breakdown: {
        zone: breakdown!.zone,
        isNight: breakdown!.isNight,
        surchargeNote: breakdown!.surchargeNote ?? null,
      },
      eligibleProviderCount: eligibleForCategory.length,
      expiresAt: matchingExpiresAt.toISOString(),
      autoDispatch: true,
    });
  });

  // GET /api/v1/requests/open/matching — helper inbox (before :id)
  router.get("/api/v1/requests/open/matching", async (_req: Request, res: Response) => {
    const store = await getStore();
    const fresh = (await store.listMatchingRequests()).map((record) => ({
      id: record.id,
      category: record.category,
      quoteAmount: record.quoteAmount,
      currency: record.currency,
      etaMinutes: record.etaMinutes,
      latitude: record.latitude,
      longitude: record.longitude,
      createdAt: record.createdAt,
    }));
    return res.json({ requests: fresh });
  });

  // GET /api/v1/requests/:id
  router.get("/api/v1/requests/:id", async (req: Request, res: Response) => {
    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record) return res.status(404).json({ error: "Request not found" });

    const provider = record.providerId
      ? await store.findProviderById(record.providerId)
      : null;

    return res.json({
      id: record.id,
      status: record.status,
      category: record.category,
      quoteAmount: record.quoteAmount,
      currency: record.currency,
      etaMinutes: record.etaMinutes,
      latitude: record.latitude,
      longitude: record.longitude,
      customerId: record.customerId,
      providerId: record.providerId,
      matchingExpiresAt: record.matchingExpiresAt,
      provider: provider
        ? {
            id: provider.id,
            name: provider.name,
            avatarUrl: (await getProviderAvatar(provider.id)) ?? provider.avatarUrl ?? null,
            ratingAverage: provider.ratingAverage > 0 ? provider.ratingAverage : 0,
            ratingCount: await store.countRatingsForUser(provider.userId),
            type: provider.type,
            workStatus: provider.workStatus,
            latitude: provider.latitude,
            longitude: provider.longitude,
          }
        : null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  });

  // POST /api/v1/requests/:id/accept — provider manually accepts
  router.post("/api/v1/requests/:id/accept", async (req: Request, res: Response) => {
    const parsed = acceptSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid acceptance input", details: parsed.error.flatten() });
    }

    try {
      const sessionProvider = await requireProvider(req);
      if (parsed.data.providerId && parsed.data.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });

      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_ACCEPTED");

      const provider = await store.findProviderById(sessionProvider.id);
      if (!provider) return res.status(404).json({ error: "Provider not found" });
      const pendingOffer = await store.findPendingOffer(record.id, provider.id);
      const isDirectOffer = Boolean(pendingOffer);
      if (record.providerId && record.providerId !== provider.id) {
        return res.status(403).json({ error: "This request was sent to another provider" });
      }
      try {
        if (isDirectOffer) {
          if (
            provider.verificationStatus !== "VERIFIED" ||
            provider.workStatus !== "ONLINE_AVAILABLE"
          ) {
            return res.status(403).json({ error: "Provider is not available" });
          }
        } else {
          assertCanAcceptRequest(provider, record.category);
        }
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
        await wallet.reserve(provider.id, record.id, record.quoteAmount);
      } catch (e) {
        if (wallet.isInsufficientCreditsError(e)) {
          const required = "required" in e ? Number(e.required) : wallet.commissionFor(record.quoteAmount);
          const available = "available" in e ? Number(e.available) : 0;
          return res.status(402).json({
            error: e instanceof Error
              ? e.message
              : `Nemate dovoljno kredita. Potrebno ${required.toLocaleString("sr-RS")} RSD.`,
            code: "INSUFFICIENT_CREDITS",
            required,
            available,
          });
        }
        console.error("[requests] Wallet reserve failed:", (e as Error).message);
        return res.status(402).json({
          error: "Novčanik nije spreman za rezervaciju. Proverite kredite ili pokušajte ponovo.",
          code: "WALLET_RESERVE_FAILED",
        });
      }

      const pin = generateCompletionPin(record.id);
      rememberCompletionPin(record.id, pin.pin);
      const assigned = await store.tryAssignProvider(record.id, provider.id, {
        status: tx.newStatus,
        completionPinHash: pin.pinHash,
        completionPinExpiresAt: pin.expiresAt,
      });
      if (!assigned) {
        clearCompletionPin(record.id);
        await wallet.refund(provider.id, record.id, record.quoteAmount).catch(() => undefined);
        return res.status(409).json({ error: "Request already assigned" });
      }

      if (pendingOffer) {
        await store.updateProviderOffer(pendingOffer.id, "ACCEPTED");
      }

      await store.updateProvider(provider.id, {
        workStatus: transitionWorkStatus(provider.workStatus, "EN_ROUTE", "job"),
      });

      io.to(`request:${record.id}`).emit("request.accepted", {
        requestId: record.id,
        providerId: provider.id,
        providerName: provider.name,
        providerRating: provider.ratingAverage,
        etaMinutes: record.etaMinutes,
        completionPin: pin.pin,
        status: assigned.status,
      });
      io.emit("request.accepted", {
        requestId: record.id,
        providerId: provider.id,
        providerName: provider.name,
        providerRating: provider.ratingAverage,
        etaMinutes: record.etaMinutes,
        completionPin: pin.pin,
        status: assigned.status,
      });

      return res.json({
        id: record.id,
        status: assigned.status,
        provider: {
          id: provider.id,
          name: provider.name,
          ratingAverage: provider.ratingAverage,
        },
      });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/decline — provider declines a pending offer
  router.post("/api/v1/requests/:id/decline", async (req: Request, res: Response) => {
    const parsed = acceptSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid decline input", details: parsed.error.flatten() });
    }

    try {
      const sessionProvider = await requireProvider(req);
      if (parsed.data.providerId && parsed.data.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record || record.status !== "MATCHING") {
        return res.status(404).json({ error: "Request not found" });
      }
      if (record.providerId && record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "This request was sent to another provider" });
      }

      const offer = await store.findPendingOffer(record.id, sessionProvider.id);
      if (!offer) return res.status(404).json({ error: "Offer not found" });

      const tx = transition(record.status as AssistanceRequestStatus, "CANCELLED_BY_PROVIDER");
      await store.updateProviderOffer(offer.id, "DECLINED");
      await store.updateRequest(record.id, { status: tx.newStatus });
      io.emit("request.cancelled", {
        requestId: record.id,
        reason: "PROVIDER_DECLINED",
      });
      return res.json({ id: record.id, status: tx.newStatus });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/en-route — provider marks themselves en route
  router.post("/api/v1/requests/:id/en-route", async (req: Request, res: Response) => {
    try {
      const sessionProvider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_EN_ROUTE");
      await store.updateRequest(record.id, { status: tx.newStatus });
      const provider = await store.findProviderById(sessionProvider.id);
      if (provider && provider.workStatus !== "EN_ROUTE") {
        await store.updateProvider(provider.id, {
          workStatus: transitionWorkStatus(provider.workStatus, "EN_ROUTE", "job"),
        });
      }
      io.to(`request:${record.id}`).emit("request.en_route", { requestId: record.id });
      return res.json({ id: record.id, status: tx.newStatus });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/on-site — provider marks arrival
  router.post("/api/v1/requests/:id/on-site", async (req: Request, res: Response) => {
    try {
      const sessionProvider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_ON_SITE");
      await store.updateRequest(record.id, { status: tx.newStatus });
      const provider = await store.findProviderById(sessionProvider.id);
      if (provider) {
        await store.updateProvider(provider.id, {
          workStatus: transitionWorkStatus(provider.workStatus, "ON_SITE", "job"),
        });
      }
      io.to(`request:${record.id}`).emit("request.on_site", { requestId: record.id });
      return res.json({ id: record.id, status: tx.newStatus });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/complete — PIN confirmation by customer
  router.post("/api/v1/requests/:id/complete", async (req: Request, res: Response) => {
    const parsed = completionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid completion input", details: parsed.error.flatten() });
    }

    try {
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });

      try {
        const customer = await requireCustomer(req);
        if (
          record.customerId !== customer.id &&
          !(allowDemoCustomer() && record.customerId === DEMO_CUSTOMER_ID)
        ) {
          return res.status(403).json({ error: "Forbidden" });
        }
      } catch (error) {
        if (
          error instanceof UnauthorizedSessionError &&
          allowDemoCustomer() &&
          record.customerId === DEMO_CUSTOMER_ID
        ) {
          // Demo requests may be completed without a customer cookie in test/dev.
        } else {
          const mapped = mapSessionError(error, res);
          if (mapped) return mapped;
          throw error;
        }
      }

      assertValidCompletionPin(
        record.id,
        parsed.data.pin,
        record.completionPinHash,
        record.completionPinExpiresAt
      );

      const tx = transition(record.status as AssistanceRequestStatus, "COMPLETION_CONFIRMED");

      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);
        if (provider) {
          await wallet.capture(provider.id, record.id, record.quoteAmount);
        }
      }

      await store.updateRequest(record.id, { status: tx.newStatus });

      const reservation = await store.findReservationByRequestId(record.id);
      if (reservation?.status === "AUTHORIZED") {
        await store.updateReservation(record.id, { status: "CAPTURED", capturedAt: new Date() });
      }

      let savedRating: number | null = null;
      let ratingSaved = false;
      let ratingAverage: number | null = null;
      let ratingCount: number | null = null;
      let ratingError: string | null = null;
      if (parsed.data.rating && record.providerId) {
        const persisted = await persistProviderRating({
          store,
          requestId: record.id,
          customerId: record.customerId,
          providerId: record.providerId,
          score: parsed.data.rating,
          comment: parsed.data.comment,
        });
        ratingSaved = persisted.ratingSaved;
        ratingAverage = persisted.ratingAverage;
        ratingCount = persisted.ratingCount;
        ratingError = persisted.ratingError;
        if (ratingSaved) savedRating = parsed.data.rating;
      }

      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);
        if (provider) {
          await store.updateProvider(provider.id, {
            workStatus: transitionWorkStatus(provider.workStatus, "ONLINE_AVAILABLE", "job"),
          });
        }
      }

      clearCompletionPin(record.id);
      io.emit("request.completed", {
        requestId: record.id,
        capturedAmount: record.quoteAmount,
        ratingSaved,
        ratingAverage,
        ratingCount,
      });
      return res.json({
        id: record.id,
        status: tx.newStatus,
        capturedAmount: record.quoteAmount,
        rating: savedRating,
        ratingSaved,
        ratingAverage,
        ratingCount,
        ratingError,
      });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      if (
        e instanceof InvalidCompletionPinError ||
        e instanceof ExpiredCompletionPinError
      ) {
        return res.status(400).json({ error: e.message });
      }
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/rate — ocena posle završetka (npr. majstor završio prvi)
  router.post("/api/v1/requests/:id/rate", async (req: Request, res: Response) => {
    const parsed = ratingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid rating input", details: parsed.error.flatten() });
    }

    try {
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (record.status !== "COMPLETED") {
        return res.status(409).json({ error: "Request is not completed yet" });
      }
      if (!record.providerId) {
        return res.status(409).json({ error: "No provider assigned" });
      }

      try {
        const customer = await requireCustomer(req);
        if (
          record.customerId !== customer.id &&
          !(allowDemoCustomer() && record.customerId === DEMO_CUSTOMER_ID)
        ) {
          return res.status(403).json({ error: "Forbidden" });
        }
      } catch (error) {
        if (
          error instanceof UnauthorizedSessionError &&
          allowDemoCustomer() &&
          record.customerId === DEMO_CUSTOMER_ID
        ) {
          // Demo rating without customer cookie.
        } else {
          const mapped = mapSessionError(error, res);
          if (mapped) return mapped;
          throw error;
        }
      }

      const persisted = await persistProviderRating({
        store,
        requestId: record.id,
        customerId: record.customerId,
        providerId: record.providerId,
        score: parsed.data.rating,
        comment: parsed.data.comment,
      });

      if (!persisted.ratingSaved) {
        return res.status(500).json({
          error: persisted.ratingError ?? "Failed to save rating",
          ratingSaved: false,
        });
      }

      io.emit("request.rated", {
        requestId: record.id,
        ratingAverage: persisted.ratingAverage,
        ratingCount: persisted.ratingCount,
      });

      return res.json({
        id: record.id,
        rating: parsed.data.rating,
        ratingSaved: true,
        ratingAverage: persisted.ratingAverage,
        ratingCount: persisted.ratingCount,
      });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      throw e;
    }
  });

  // POST /api/v1/requests/:id/provider-complete — provider marks job done with PIN
  router.post("/api/v1/requests/:id/provider-complete", async (req: Request, res: Response) => {
    const parsed = completionSchema.safeParse(req.body ?? { pin: req.body?.pin });
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid completion input", details: parsed.error.flatten() });
    }

    try {
      const sessionProvider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (!record.providerId || record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "No provider assigned" });
      }

      assertValidCompletionPin(
        record.id,
        parsed.data.pin,
        record.completionPinHash,
        record.completionPinExpiresAt
      );

      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_SELF_COMPLETED");

      const provider = await store.findProviderById(record.providerId);
      if (provider) {
        await wallet.capture(provider.id, record.id, record.quoteAmount);
        await store.updateProvider(provider.id, {
          workStatus: transitionWorkStatus(provider.workStatus, "ONLINE_AVAILABLE", "job"),
        });
      }

      await store.updateRequest(record.id, { status: tx.newStatus });
      clearCompletionPin(record.id);

      io.emit("request.completed", { requestId: record.id, capturedAmount: record.quoteAmount });
      return res.json({ id: record.id, status: tx.newStatus, capturedAmount: record.quoteAmount });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      if (
        e instanceof InvalidCompletionPinError ||
        e instanceof ExpiredCompletionPinError
      ) {
        return res.status(400).json({ error: e.message });
      }
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // GET /api/v1/requests/:id/location — polling fallback for provider location
  router.get("/api/v1/requests/:id/location", async (req: Request, res: Response) => {
    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record || !record.providerId) return res.status(404).json({ error: "Tracking not available" });
    const provider = await store.findProviderById(record.providerId);
    if (!provider) return res.status(404).json({ error: "Provider not found" });
    const distanceKm = haversineKm(
      provider.latitude,
      provider.longitude,
      Number(record.latitude),
      Number(record.longitude)
    );
    const etaMinutes = etaFromDistanceKm(distanceKm, record.status);
    const meta = getProviderLocationMeta(provider.id);
    return res.json({
      latitude: provider.latitude,
      longitude: provider.longitude,
      heading: meta?.heading,
      distanceKm: roundKm(distanceKm),
      etaMinutes,
      status: record.status,
      updatedAt: meta?.updatedAt?.toISOString() ?? null,
    });
  });

  // POST /api/v1/requests/:id/cancel
  router.post("/api/v1/requests/:id/cancel", async (req: Request, res: Response) => {
    try {
      let customerId: string | null = null;
      try {
        customerId = (await requireCustomer(req)).id;
      } catch (error) {
        if (error instanceof UnauthorizedSessionError && allowDemoCustomer()) {
          customerId = null;
        } else {
          const mapped = mapSessionError(error, res);
          if (mapped) return mapped;
          throw error;
        }
      }

      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (
        customerId &&
        record.customerId !== customerId &&
        !(allowDemoCustomer() && record.customerId === DEMO_CUSTOMER_ID)
      ) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const tx = transition(record.status as AssistanceRequestStatus, "CANCELLED_BY_CUSTOMER");

      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);

        if (provider) {
          if (tx.refundProviderCredits) {
            await wallet.refund(provider.id, record.id, record.quoteAmount);
          }
          if (tx.captureProviderCredits) {
            await wallet.capture(provider.id, record.id, record.quoteAmount);
          }
          if (tx.applyProviderPenalty) {
            await wallet.penalty(provider.id, record.id);
          }
          await store.updateProvider(provider.id, {
            workStatus: transitionWorkStatus(provider.workStatus, "ONLINE_AVAILABLE", "job"),
          });
        }
      }

      await store.updateRequest(record.id, { status: tx.newStatus });
      clearCompletionPin(record.id);

      io.emit("request.cancelled", { requestId: record.id });
      return res.json({ id: record.id, status: tx.newStatus });
    } catch (e) {
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });
}
