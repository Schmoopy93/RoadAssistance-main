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
  InvalidProviderStatusTransitionError,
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
  peekCompletionPin,
  rememberCompletionPin,
} from "../../domain/completion-pin.service.js";
import {
  transition,
  InvalidTransitionError,
  type AssistanceRequestStatus,
} from "../../domain/request-state-machine.js";
import { estimateRoute } from "../../domain/routing.service.js";
import { getProviderLocationMeta } from "../../domain/provider-location-meta.js";
import * as wallet from "../../domain/wallet.service.js";
import {
  MonthlyRequestLimitError,
  assertMonthlyRequestAllowance,
  recordRequestAcceptance,
  withProviderAcceptanceLock,
} from "../../domain/subscription-plan.service.js";
import {
  acceptSchema,
  completionSchema,
  quoteRevisionDecisionSchema,
  quoteRevisionSchema,
  ratingSchema,
  requestSchema,
  rescheduleSchema,
} from "../schemas.js";
import {
  allowDemoCustomer,
  requireCustomer,
  requireProvider,
} from "../../http/session-auth.js";
import {
  accessInputFromRequest,
  authorizeRequestAccess,
  listVisibleMatchingRequests,
} from "../../http/request-access.js";
import { emitRequestEvent } from "../../http/request-events.js";
import {
  SCHEDULED_OFFER_TIMEOUT_MS,
  isWithinAvailability,
} from "../../domain/scheduling.service.js";
import {
  assertIntakeComplete,
  intakeQuestionsForCategory,
} from "../../domain/intake.service.js";
import { servicePricingPayload } from "../../domain/service-pricing.js";
import {
  getRequestViewed,
  markRequestViewed,
} from "../../infrastructure/request-views.js";

const CONTACT_UNLOCK_STATUSES = new Set(["ASSIGNED", "EN_ROUTE", "ON_SITE", "COMPLETED"]);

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
      await emitRequestEvent(io, record, "request.cancelled", {
        requestId,
        reason: "MATCHING_TIMEOUT",
      }, { includeEligibleProviders: true });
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

    const {
      category,
      description,
      location,
      providerId,
      serviceId,
      scheduledAt: scheduledAtRaw,
      intakePhotos,
      intakeAnswers,
    } = parsed.data;

    if (process.env.NODE_ENV !== "test") {
      const intakeError = assertIntakeComplete(category, intakePhotos, intakeAnswers);
      if (intakeError) {
        return res.status(400).json({ error: intakeError, code: "INTAKE_REQUIRED" });
      }
    }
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

    const scheduledAt = scheduledAtRaw ? new Date(scheduledAtRaw) : undefined;
    if (scheduledAtRaw) {
      if (!scheduledAt || Number.isNaN(scheduledAt.getTime())) {
        return res.status(400).json({ error: "Neispravan termin" });
      }
      if (scheduledAt.getTime() <= Date.now()) {
        return res.status(400).json({ error: "Termin mora biti u budućnosti" });
      }
      if (!providerId || !directProvider) {
        return res.status(400).json({ error: "Za zakazani termin potrebno je izabrati majstora" });
      }
    }

    if (providerId || serviceId) {
      if (!providerId || !serviceId || !directProvider || !directService) {
        return res.status(404).json({ error: "Selected provider or service not found" });
      }
      if (directProvider.verificationStatus !== "VERIFIED") {
        return res.status(409).json({ error: "Selected provider is currently unavailable" });
      }
      if (!scheduledAt && directProvider.workStatus !== "ONLINE_AVAILABLE") {
        return res.status(409).json({ error: "Selected provider is currently unavailable" });
      }
    }

    if (scheduledAt && directProvider) {
      const windows = await store.listAvailabilityWindows(directProvider.id);
      if (!isWithinAvailability(scheduledAt, windows)) {
        return res.status(409).json({ error: "Izabrani termin nije u radnom vremenu majstora" });
      }
      const rangeFrom = new Date(scheduledAt.getTime() - 60 * 60_000);
      const rangeTo = new Date(scheduledAt.getTime() + 60 * 60_000);
      const booked = await store.listBookedScheduleStarts(directProvider.id, rangeFrom, rangeTo);
      const slotTaken = booked.some(
        (start) => Math.abs(start.getTime() - scheduledAt.getTime()) < 60 * 60_000
      );
      if (slotTaken) {
        return res.status(409).json({ error: "Termin je zauzet" });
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

    const offerTimeoutMs = scheduledAt ? SCHEDULED_OFFER_TIMEOUT_MS : MATCHING_TIMEOUT_MS;
    const matchingExpiresAt = new Date(Date.now() + offerTimeoutMs);
    const quoteAmount = directService?.priceRsd ?? breakdown!.totalRsd;
    const etaMinutes = directProvider
      ? (await estimateRoute(
          directProvider.latitude,
          directProvider.longitude,
          location.latitude,
          location.longitude
        )).etaMinutes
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
      scheduledAt,
      intakePhotos,
      intakeAnswers,
      status: "MATCHING",
      matchingExpiresAt,
    });

    if (directProvider && directService) {
      const offer = await store.createProviderOffer(record.id, directProvider.id, matchingExpiresAt);
      await emitRequestEvent(io, record, "request.offer", {
        offerId: offer.id,
        requestId: record.id,
        providerId: directProvider.id,
        providerName: directProvider.name,
        service: servicePricingPayload(directService),
        location: { latitude: record.latitude, longitude: record.longitude },
        scheduledAt: record.scheduledAt?.toISOString() ?? null,
        expiresAt: matchingExpiresAt.toISOString(),
      }, { providerIds: [directProvider.id] });
      scheduleMatchingTimeout(record.id, io, offerTimeoutMs);
      return res.status(201).json({
        id: record.id,
        status: record.status,
        offerId: offer.id,
        providerId: directProvider.id,
        service: servicePricingPayload(directService),
        quote: { amount: quoteAmount, currency: "RSD", etaMinutes },
        scheduledAt: record.scheduledAt?.toISOString() ?? null,
        mode: record.scheduledAt ? "scheduled" : "urgent",
        expiresAt: matchingExpiresAt.toISOString(),
        autoDispatch: false,
      });
    }

    const eligible = await store.findVerifiedAvailableProviders();
    const eligibleForCategory = eligible.filter((p) => canAcceptCategory(p, category));
    await emitRequestEvent(io, record, "request.created", {
      requestId: record.id,
      category: record.category,
      location: { latitude: record.latitude, longitude: record.longitude },
      quote: { amount: quoteAmount, currency: "RSD", etaMinutes },
      eligibleProviderCount: eligibleForCategory.length,
    }, { includeEligibleProviders: true });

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
  router.get("/api/v1/requests/open/matching", async (req: Request, res: Response) => {
    const visible = await listVisibleMatchingRequests(req);
    if (!visible.ok) {
      return res.status(visible.status).json({
        error: visible.status === 401 ? "Prijava je obavezna." : "Forbidden",
      });
    }
    const fresh = visible.requests.map((record) => ({
      id: record.id,
      category: record.category,
      quoteAmount: record.quoteAmount,
      currency: record.currency,
      etaMinutes: record.etaMinutes,
      latitude: record.latitude,
      longitude: record.longitude,
      intakePhotoCount: record.intakePhotos?.length ?? 0,
      createdAt: record.createdAt,
    }));
    return res.json({ requests: fresh });
  });

  router.get("/api/v1/requests/intake-questions", (req: Request, res: Response) => {
    const category = typeof req.query.category === "string" ? req.query.category : "";
    if (!category.trim()) {
      return res.status(400).json({ error: "category je obavezan" });
    }
    return res.json({
      category,
      questions: intakeQuestionsForCategory(category),
      minPhotos: 1,
      maxPhotos: 3,
    });
  });

  // GET /api/v1/requests/:id
  router.get("/api/v1/requests/:id", async (req: Request, res: Response) => {
    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record) return res.status(404).json({ error: "Request not found" });

    const access = await authorizeRequestAccess(accessInputFromRequest(req), record, {
      allowMatchingProvider: true,
    });
    if (!access.allowed) {
      return res.status(access.status).json({
        error: access.status === 401 ? "Prijava je obavezna." : "Forbidden",
      });
    }

    const provider = record.providerId
      ? await store.findProviderById(record.providerId)
      : null;
    const contactUnlocked =
      CONTACT_UNLOCK_STATUSES.has(record.status)
      && record.proposedQuoteStatus !== "PENDING";
    const viewed = getRequestViewed(record.id);

    return res.json({
      id: record.id,
      status: record.status,
      category: record.category,
      quoteAmount: record.quoteAmount,
      currency: record.currency,
      etaMinutes: record.etaMinutes,
      scheduledAt: record.scheduledAt?.toISOString() ?? null,
      mode: record.scheduledAt ? "scheduled" : "urgent",
      trackingEnabled: !record.scheduledAt,
      contactLocked: !contactUnlocked,
      providerViewedAt: viewed?.viewedAt ?? null,
      proposedQuoteAmount: record.proposedQuoteAmount ?? null,
      proposedQuoteReason: record.proposedQuoteReason ?? null,
      proposedQuoteStatus: record.proposedQuoteStatus ?? "NONE",
      intakePhotoCount: record.intakePhotos?.length ?? 0,
      intakeAnswers: record.intakeAnswers ?? null,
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
      completionPin:
        (access.role === "customer" || access.role === "demo")
        && ["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(record.status)
          ? peekCompletionPin(record.id) ?? null
          : undefined,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  });

  // POST /api/v1/requests/:id/view — majstor je pregledao zahtev (obaveštenje klijentu)
  router.post("/api/v1/requests/:id/view", async (req: Request, res: Response) => {
    try {
      const sessionProvider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (record.status !== "MATCHING") {
        return res.status(409).json({ error: "Pregled je moguć samo dok zahtev čeka majstora." });
      }
      const pendingOffer = await store.findPendingOffer(record.id, sessionProvider.id);
      if (!pendingOffer && record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const marked = markRequestViewed(record.id, sessionProvider.id);
      if (!marked.alreadyViewed) {
        const payload = {
          requestId: record.id,
          providerId: sessionProvider.id,
          providerName: sessionProvider.name,
          viewedAt: marked.viewedAt,
        };
        await emitRequestEvent(io, record, "request.viewed", payload, {
          providerIds: [sessionProvider.id],
        });
      }
      return res.json({
        requestId: record.id,
        viewedAt: marked.viewedAt,
        alreadyViewed: marked.alreadyViewed,
      });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      throw e;
    }
  });

  // GET /api/v1/requests/:id/contacts — phones after ASSIGNED, locked while doplata PENDING
  router.get("/api/v1/requests/:id/contacts", async (req: Request, res: Response) => {
    try {
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (!CONTACT_UNLOCK_STATUSES.has(record.status) || !record.providerId) {
        return res.status(403).json({
          error: "Kontakt se otključava tek kad majstor prihvati zahtev.",
          code: "CONTACT_LOCKED",
          contactLocked: true,
        });
      }
      if (record.proposedQuoteStatus === "PENDING") {
        return res.status(403).json({
          error: "Kontakt ostaje zaključan dok klijent ne potvrdi ili odbije doplatu.",
          code: "CONTACT_LOCKED_QUOTE_PENDING",
          contactLocked: true,
        });
      }

      let allowed = false;
      try {
        const customer = await requireCustomer(req);
        if (customer.id === record.customerId) allowed = true;
      } catch {
        // try provider
      }
      if (!allowed) {
        try {
          const provider = await requireProvider(req);
          if (provider.id === record.providerId) allowed = true;
        } catch (error) {
          const mapped = mapSessionError(error, res);
          if (mapped) return mapped;
          throw error;
        }
      }
      if (!allowed && !(allowDemoCustomer() && record.customerId === DEMO_CUSTOMER_ID)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const provider = await store.findProviderById(record.providerId);
      if (!provider) return res.status(404).json({ error: "Provider not found" });

      if (!record.contactRevealedAt) {
        await store.updateRequest(record.id, { contactRevealedAt: new Date() });
      }

      const customerPhone = await store.findUserPhone(record.customerId);

      return res.json({
        contactLocked: false,
        providerPhone: provider.phone ?? null,
        customerPhone,
        revealedAt: (record.contactRevealedAt ?? new Date()).toISOString(),
      });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      throw e;
    }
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
      if (record.proposedQuoteStatus === "PENDING") {
        return res.status(409).json({
          error: "Postoji korekcija na čekanju. Sačekajte odgovor klijenta ili neka klijent odbije predlog.",
        });
      }

      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_ACCEPTED");

      const provider = await store.findProviderById(sessionProvider.id);
      if (!provider) return res.status(404).json({ error: "Provider not found" });
      const pendingOffer = await store.findPendingOffer(record.id, provider.id);
      const isDirectOffer = Boolean(pendingOffer);
      if (record.providerId && record.providerId !== provider.id) {
        return res.status(403).json({ error: "This request was sent to another provider" });
      }
      const isScheduled = Boolean(record.scheduledAt);

      try {
        if (isDirectOffer) {
          if (provider.verificationStatus !== "VERIFIED") {
            return res.status(403).json({ error: "Provider is not available" });
          }
          if (!isScheduled && provider.workStatus !== "ONLINE_AVAILABLE") {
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

      const accepted: {
        pin: ReturnType<typeof generateCompletionPin> | null;
        assigned: Awaited<ReturnType<typeof store.tryAssignProvider>>;
      } = { pin: null, assigned: null };
      const acceptanceFailure = await withProviderAcceptanceLock(provider.id, async () => {
        try {
          await assertMonthlyRequestAllowance(provider.id);
          await wallet.reserve(provider.id, record.id, record.quoteAmount);
        } catch (e) {
          if (e instanceof MonthlyRequestLimitError) {
            return res.status(409).json({ error: e.message, code: "MONTHLY_REQUEST_LIMIT" });
          }
          if (wallet.isInsufficientCreditsError(e)) {
            const required = "required" in e ? Number(e.required) : wallet.commissionFor(record.quoteAmount);
            const available = "available" in e ? Number(e.available) : 0;
            return res.status(402).json({
              error: e instanceof Error
                ? e.message
                : `Nemate dovoljno kredita. Potrebno ${required.toLocaleString("sr-Latn-RS")} RSD.`,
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

        accepted.pin = isScheduled ? null : generateCompletionPin(record.id);
        if (accepted.pin) rememberCompletionPin(record.id, accepted.pin.pin);
        accepted.assigned = await store.tryAssignProvider(record.id, provider.id, {
          status: tx.newStatus,
          completionPinHash: accepted.pin?.pinHash,
          completionPinExpiresAt: accepted.pin?.expiresAt,
        });
        if (!accepted.assigned) {
          if (accepted.pin) clearCompletionPin(record.id);
          await wallet.refund(provider.id, record.id, record.quoteAmount).catch(() => undefined);
          return res.status(409).json({ error: "Request already assigned" });
        }
        await recordRequestAcceptance(provider.id, record.id);
        return null;
      });
      if (acceptanceFailure) return acceptanceFailure;
      const pin = accepted.pin;
      const assigned = accepted.assigned;
      if (!assigned) return res.status(409).json({ error: "Request already assigned" });

      if (pendingOffer) {
        await store.updateProviderOffer(pendingOffer.id, "ACCEPTED");
      }

      if (!isScheduled) {
        await store.updateProvider(provider.id, {
          workStatus: transitionWorkStatus(provider.workStatus, "EN_ROUTE", "job"),
        });
      }

      const acceptedPayload = {
        requestId: record.id,
        providerId: provider.id,
        providerName: provider.name,
        providerRating: provider.ratingAverage,
        etaMinutes: isScheduled ? null : record.etaMinutes,
        completionPin: pin?.pin ?? null,
        status: assigned.status,
        scheduledAt: record.scheduledAt?.toISOString() ?? null,
        mode: isScheduled ? "scheduled" as const : "urgent" as const,
        trackingEnabled: !isScheduled,
      };
      io.to(`request:${record.id}`).emit("request.accepted", acceptedPayload);

      return res.json({
        id: record.id,
        status: assigned.status,
        mode: isScheduled ? "scheduled" : "urgent",
        trackingEnabled: !isScheduled,
        scheduledAt: record.scheduledAt?.toISOString() ?? null,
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
      await emitRequestEvent(io, record, "request.cancelled", {
        requestId: record.id,
        reason: "PROVIDER_DECLINED",
      }, { providerIds: [sessionProvider.id] });
      return res.json({ id: record.id, status: tx.newStatus });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      if (e instanceof InvalidTransitionError) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // POST /api/v1/requests/:id/en-route — provider marks themselves en route (urgent only)
  router.post("/api/v1/requests/:id/en-route", async (req: Request, res: Response) => {
    try {
      const sessionProvider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (record.scheduledAt) {
        return res.status(409).json({
          error: "Zakazani termini nemaju live praćenje.",
          code: "SCHEDULED_NO_TRACKING",
        });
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

  // POST /api/v1/requests/:id/on-site — provider marks arrival (urgent only)
  router.post("/api/v1/requests/:id/on-site", async (req: Request, res: Response) => {
    try {
      const sessionProvider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (record.scheduledAt) {
        return res.status(409).json({
          error: "Zakazani termini nemaju live praćenje.",
          code: "SCHEDULED_NO_TRACKING",
        });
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
      await emitRequestEvent(io, record, "request.completed", {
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

      await emitRequestEvent(io, record, "request.rated", {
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

  // POST /api/v1/requests/:id/provider-complete — urgent needs PIN; scheduled skips PIN
  router.post("/api/v1/requests/:id/provider-complete", async (req: Request, res: Response) => {
    try {
      const sessionProvider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (!record.providerId || record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "No provider assigned" });
      }

      const isScheduled = Boolean(record.scheduledAt);
      if (!isScheduled) {
        const parsed = completionSchema.safeParse(req.body ?? { pin: req.body?.pin });
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid completion input", details: parsed.error.flatten() });
        }
        assertValidCompletionPin(
          record.id,
          parsed.data.pin,
          record.completionPinHash,
          record.completionPinExpiresAt
        );
      }

      const tx = transition(record.status as AssistanceRequestStatus, "PROVIDER_SELF_COMPLETED");

      const provider = await store.findProviderById(record.providerId);
      if (provider) {
        await wallet.capture(provider.id, record.id, record.quoteAmount);
        if (provider.workStatus === "EN_ROUTE" || provider.workStatus === "ON_SITE") {
          await store.updateProvider(provider.id, {
            workStatus: transitionWorkStatus(provider.workStatus, "ONLINE_AVAILABLE", "job"),
          });
        }
      }

      await store.updateRequest(record.id, { status: tx.newStatus });
      clearCompletionPin(record.id);

      await emitRequestEvent(io, record, "request.completed", { requestId: record.id, capturedAmount: record.quoteAmount });
      return res.json({
        id: record.id,
        status: tx.newStatus,
        capturedAmount: record.quoteAmount,
        mode: isScheduled ? "scheduled" : "urgent",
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

  // GET /api/v1/requests/:id/location — polling fallback for provider location (urgent only)
  router.get("/api/v1/requests/:id/location", async (req: Request, res: Response) => {
    const store = await getStore();
    const record = await store.findRequestById(String(req.params.id));
    if (!record || !record.providerId) return res.status(404).json({ error: "Tracking not available" });
    const access = await authorizeRequestAccess(accessInputFromRequest(req), record);
    if (!access.allowed) {
      return res.status(access.status).json({
        error: access.status === 401 ? "Prijava je obavezna." : "Forbidden",
      });
    }
    if (record.scheduledAt) {
      return res.status(409).json({
        error: "Zakazani termini nemaju live praćenje.",
        code: "SCHEDULED_NO_TRACKING",
      });
    }
    const provider = await store.findProviderById(record.providerId);
    if (!provider) return res.status(404).json({ error: "Provider not found" });
    const route = await estimateRoute(
      provider.latitude,
      provider.longitude,
      Number(record.latitude),
      Number(record.longitude),
      record.status
    );
    const meta = getProviderLocationMeta(provider.id);
    return res.json({
      latitude: provider.latitude,
      longitude: provider.longitude,
      heading: meta?.heading,
      distanceKm: route.distanceKm,
      etaMinutes: route.etaMinutes,
      routeGeometry: route.geometry,
      routeSource: route.source,
      status: record.status,
      updatedAt: meta?.updatedAt?.toISOString() ?? null,
    });
  });

  // POST /api/v1/requests/:id/quote-revision — samo pre prihvatanja (MATCHING + offer)
  router.post("/api/v1/requests/:id/quote-revision", async (req: Request, res: Response) => {
    const parsed = quoteRevisionSchema.safeParse(req.body);
    if (!parsed.success) {
      const fields = parsed.error.flatten().fieldErrors;
      const amountIssue = fields.proposedAmount?.[0];
      const reasonIssue = fields.reason?.[0];
      return res.status(400).json({
        error: reasonIssue
          ? "Unesite razlog korekcije."
          : amountIssue
            ? "Unesite validan novi iznos (veći od 0)."
            : "Neispravan predlog korekcije.",
        details: parsed.error.flatten(),
      });
    }
    try {
      const sessionProvider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });

      const pendingOffer = await store.findPendingOffer(record.id, sessionProvider.id);
      if (record.status !== "MATCHING" || !pendingOffer) {
        return res.status(409).json({
          error: "Korekcija cene je moguća samo pre prihvatanja posla (iz inboxa).",
        });
      }
      if (record.providerId && record.providerId !== sessionProvider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (parsed.data.proposedAmount <= record.quoteAmount) {
        return res.status(400).json({ error: "Novi iznos mora biti veći od trenutne cene." });
      }

      const updated = await store.updateRequest(record.id, {
        providerId: sessionProvider.id,
        proposedQuoteAmount: parsed.data.proposedAmount,
        proposedQuoteReason: parsed.data.reason,
        proposedQuoteStatus: "PENDING",
      });
      const payload = {
        requestId: record.id,
        proposedAmount: updated.proposedQuoteAmount,
        reason: updated.proposedQuoteReason,
        status: "PENDING" as const,
        providerId: sessionProvider.id,
        providerName: sessionProvider.name,
        matching: true,
      };
      await emitRequestEvent(io, record, "request.quote_revision", payload, {
        providerIds: [sessionProvider.id],
      });
      return res.json({
        id: updated.id,
        proposedQuoteAmount: updated.proposedQuoteAmount,
        proposedQuoteReason: updated.proposedQuoteReason,
        proposedQuoteStatus: updated.proposedQuoteStatus,
      });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      throw e;
    }
  });

  // POST /api/v1/requests/:id/quote-revision/decision — klijent potvrđuje/odbija
  router.post("/api/v1/requests/:id/quote-revision/decision", async (req: Request, res: Response) => {
    const parsed = quoteRevisionDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid decision", details: parsed.error.flatten() });
    }
    try {
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (record.proposedQuoteStatus !== "PENDING" || record.proposedQuoteAmount == null) {
        return res.status(409).json({ error: "Nema predloga doplate na čekanju." });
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
          // demo
        } else {
          const mapped = mapSessionError(error, res);
          if (mapped) return mapped;
          throw error;
        }
      }

      const wasMatching = record.status === "MATCHING";

      if (!wasMatching) {
        return res.status(409).json({
          error: "Korekcija važi samo pre prihvatanja posla.",
        });
      }

      if (parsed.data.decision === "decline") {
        const updated = await store.clearMatchingQuoteProposal(record.id);
        await emitRequestEvent(io, record, "request.quote_revision", {
          requestId: record.id,
          status: "DECLINED",
          proposedAmount: record.proposedQuoteAmount,
          matching: true,
        }, {
          includeEligibleProviders: true,
          providerIds: record.providerId ? [record.providerId] : [],
        });
        return res.json({
          id: updated.id,
          quoteAmount: updated.quoteAmount,
          proposedQuoteStatus: updated.proposedQuoteStatus ?? "NONE",
          status: updated.status,
        });
      }

      const nextAmount = record.proposedQuoteAmount;
      if (!record.providerId) {
        return res.status(409).json({ error: "Predlog nema vezanog majstora." });
      }
      const provider = await store.findProviderById(record.providerId);
      if (!provider) return res.status(404).json({ error: "Provider not found" });

      const isScheduled = Boolean(record.scheduledAt);
      const accepted: {
        pin: ReturnType<typeof generateCompletionPin> | null;
        assigned: Awaited<ReturnType<typeof store.tryAssignProvider>>;
      } = { pin: null, assigned: null };
      const acceptanceFailure = await withProviderAcceptanceLock(provider.id, async () => {
        try {
          await assertMonthlyRequestAllowance(provider.id);
          await wallet.reserve(provider.id, record.id, nextAmount);
        } catch (e) {
          if (e instanceof MonthlyRequestLimitError) {
            return res.status(409).json({ error: e.message, code: "MONTHLY_REQUEST_LIMIT" });
          }
          if (wallet.isInsufficientCreditsError(e)) {
            return res.status(402).json({
              error: "Majstor nema dovoljno kredita za rezervaciju. Sačekajte dopunu novčanika.",
              code: "INSUFFICIENT_CREDITS",
            });
          }
          throw e;
        }

        accepted.pin = isScheduled ? null : generateCompletionPin(record.id);
        if (accepted.pin) rememberCompletionPin(record.id, accepted.pin.pin);
        let tx;
        try {
          tx = transition("MATCHING", "PROVIDER_ACCEPTED");
        } catch (e) {
          if (accepted.pin) clearCompletionPin(record.id);
          await wallet.refund(provider.id, record.id, nextAmount).catch(() => undefined);
          throw e;
        }
        accepted.assigned = await store.tryAssignProvider(record.id, provider.id, {
          status: tx.newStatus,
          completionPinHash: accepted.pin?.pinHash,
          completionPinExpiresAt: accepted.pin?.expiresAt,
        });
        if (!accepted.assigned) {
          if (accepted.pin) clearCompletionPin(record.id);
          await wallet.refund(provider.id, record.id, nextAmount).catch(() => undefined);
          return res.status(409).json({ error: "Request already assigned" });
        }
        await recordRequestAcceptance(provider.id, record.id);
        return null;
      });
      if (acceptanceFailure) return acceptanceFailure;
      const pin = accepted.pin;
      const assigned = accepted.assigned;
      if (!assigned) return res.status(409).json({ error: "Request already assigned" });

      const pendingOffer = await store.findPendingOffer(record.id, provider.id);
      if (pendingOffer) {
        await store.updateProviderOffer(pendingOffer.id, "ACCEPTED");
      }
      if (!isScheduled) {
        await store.updateProvider(provider.id, {
          workStatus: transitionWorkStatus(provider.workStatus, "EN_ROUTE", "job"),
        });
      }

      const updated = await store.updateRequest(record.id, {
        quoteAmount: nextAmount,
        proposedQuoteStatus: "ACCEPTED",
      });

      const acceptedPayload = {
        requestId: record.id,
        providerId: provider.id,
        providerName: provider.name,
        providerRating: provider.ratingAverage,
        etaMinutes: isScheduled ? null : record.etaMinutes,
        completionPin: pin?.pin ?? null,
        status: assigned.status,
        scheduledAt: record.scheduledAt?.toISOString() ?? null,
        mode: isScheduled ? "scheduled" as const : "urgent" as const,
        trackingEnabled: !isScheduled,
        quoteAmount: nextAmount,
      };
      io.to(`request:${record.id}`).emit("request.accepted", acceptedPayload);
      await emitRequestEvent(io, record, "request.quote_revision", {
        requestId: record.id,
        status: "ACCEPTED",
        quoteAmount: nextAmount,
        proposedAmount: nextAmount,
        matching: true,
      });
      return res.json({
        id: updated.id,
        quoteAmount: updated.quoteAmount,
        proposedQuoteStatus: updated.proposedQuoteStatus,
        status: assigned.status,
        completionPin: pin?.pin ?? null,
      });
    } catch (e) {
      const mapped = mapSessionError(e, res);
      if (mapped) return mapped;
      throw e;
    }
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

      const hadContact =
        Boolean(record.contactRevealedAt) ||
        CONTACT_UNLOCK_STATUSES.has(record.status);

      const tx = transition(record.status as AssistanceRequestStatus, "CANCELLED_BY_CUSTOMER");

      if (record.providerId) {
        const provider = await store.findProviderById(record.providerId);

        if (provider) {
          if (tx.refundProviderCredits) {
            try {
              await wallet.refund(provider.id, record.id, record.quoteAmount);
            } catch (walletError) {
              console.error("[requests] cancel refund failed:", (walletError as Error).message);
            }
          }
          if (tx.captureProviderCredits) {
            try {
              await wallet.capture(provider.id, record.id, record.quoteAmount);
            } catch (walletError) {
              console.error("[requests] cancel capture failed:", (walletError as Error).message);
              try {
                await wallet.refund(provider.id, record.id, record.quoteAmount);
              } catch (refundError) {
                console.error("[requests] cancel refund fallback failed:", (refundError as Error).message);
              }
            }
          }
          if (tx.applyProviderPenalty) {
            try {
              await wallet.penalty(provider.id, record.id);
            } catch (walletError) {
              console.error("[requests] cancel penalty failed:", (walletError as Error).message);
            }
          }
          if (provider.workStatus === "EN_ROUTE" || provider.workStatus === "ON_SITE") {
            try {
              await store.updateProvider(provider.id, {
                workStatus: transitionWorkStatus(provider.workStatus, "ONLINE_AVAILABLE", "job"),
              });
            } catch (statusError) {
              if (!(statusError instanceof InvalidProviderStatusTransitionError)) {
                console.error("[requests] cancel provider status reset failed:", (statusError as Error).message);
              }
            }
          }
        }
      }

      let bypassStrike: { strikeCount: number; status: string } | null = null;
      if (customerId && hadContact && ["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(record.status)) {
        try {
          bypassStrike = await store.incrementUserBypassStrike(customerId);
        } catch (strikeError) {
          console.error("[requests] cancel bypass strike failed:", (strikeError as Error).message);
        }
      }

      await store.updateRequest(record.id, { status: tx.newStatus });
      clearCompletionPin(record.id);

      await emitRequestEvent(io, record, "request.cancelled", { requestId: record.id }, {
        includeEligibleProviders: true,
      });
      return res.json({
        id: record.id,
        status: tx.newStatus,
        bypassStrike,
      });
    } catch (e) {
      if (e instanceof InvalidTransitionError) {
        return res.status(409).json({
          error: "Zahtev se više ne može otkazati u ovom statusu.",
          code: "CANCEL_NOT_ALLOWED",
        });
      }
      throw e;
    }
  });

  router.patch("/api/v1/requests/:id/schedule", async (req: Request, res: Response) => {
    const parsed = rescheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid schedule input", details: parsed.error.flatten() });
    }

    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const record = await store.findRequestById(String(req.params.id));
      if (!record) return res.status(404).json({ error: "Request not found" });
      if (record.providerId !== provider.id) {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (["COMPLETED", "CANCELLED"].includes(record.status)) {
        return res.status(409).json({ error: "Zahtev se ne može pomeriti" });
      }

      const scheduledAt = new Date(parsed.data.scheduledAt);
      if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        return res.status(400).json({ error: "Termin mora biti u budućnosti" });
      }

      const windows = await store.listAvailabilityWindows(provider.id);
      if (!isWithinAvailability(scheduledAt, windows)) {
        return res.status(409).json({ error: "Izabrani termin nije u radnom vremenu" });
      }

      const rangeFrom = new Date(scheduledAt.getTime() - 60 * 60_000);
      const rangeTo = new Date(scheduledAt.getTime() + 60 * 60_000);
      const booked = await store.listBookedScheduleStarts(provider.id, rangeFrom, rangeTo, record.id);
      const slotTaken = booked.some(
        (start) => Math.abs(start.getTime() - scheduledAt.getTime()) < 60 * 60_000
      );
      if (slotTaken) {
        return res.status(409).json({ error: "Termin je zauzet" });
      }

      const updated = await store.updateRequest(record.id, { scheduledAt });
      await emitRequestEvent(io, updated, "request.rescheduled", {
        requestId: updated.id,
        scheduledAt: updated.scheduledAt?.toISOString() ?? null,
      });
      return res.json({
        id: updated.id,
        scheduledAt: updated.scheduledAt?.toISOString() ?? null,
        status: updated.status,
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });
}
