import type { Request, Response, Router } from "express";
import { randomUUID } from "node:crypto";
import { resolveInterventionCode, UnknownInterventionCodeError } from "@krecem/shared";
import { getStore } from "../../infrastructure/store.js";
import { normalizePhone, InvalidPhoneError } from "../../domain/auth.service.js";
import { catalogUsesDatabase, findCatalogJobType, listCatalogJobTypes } from "../../domain/catalog.service.js";
import {
  InvalidProviderStatusTransitionError,
  ProviderCategoryNotAllowedError,
  ProviderNotVerifiedError,
  canAcceptCategory,
  inferProviderTypeFromJobs,
  normalizeAcceptedCategories,
  normalizeVerticalCodes,
  toProviderTier,
  transitionWorkStatus,
  workStatusToAvailable,
} from "../../domain/provider-fleet.service.js";
import * as wallet from "../../domain/wallet.service.js";
import {
  InvalidProviderCredentialsError,
  ProviderSessionError,
  authenticateProvider,
  createProviderSession,
  hashProviderPassword,
  revokeProviderSession,
} from "../../domain/provider-auth.service.js";
import {
  providerAvailabilitySchema,
  providerCategoriesSchema,
  providerLoginSchema,
  providerProfileSchema,
  providerRegisterSchema,
  providerServiceSchema,
  providerServiceUpdateSchema,
  providerSubscriptionSchema,
  providerVerifySchema,
  providerWorkStatusSchema,
} from "../schemas.js";
import { servicePricingPayload, subscriptionRankBoost } from "../../domain/service-pricing.js";
import { getMonthlyRequestAllowance } from "../../domain/subscription-plan.service.js";
import {
  buildAvailableSlots,
  normalizeAvailabilityWindows,
  resolveAvailabilityWindows,
} from "../../domain/scheduling.service.js";
import { getProviderAvatar, setProviderAvatar } from "../../infrastructure/avatar-store.js";
import {
  removeProviderPushSubscription,
  saveProviderPushSubscription,
} from "../../infrastructure/push-subscriptions.js";
import { isAdminRequest } from "../../http/admin-auth.js";
import {
  clearProviderSessionCookie,
  requireProvider,
  setProviderSessionCookie,
} from "../../http/session-auth.js";
import { config } from "../../config/env.js";
import { setProviderLocationMeta } from "../../domain/provider-location-meta.js";

async function recordSubscriptionPayment(
  providerId: string,
  userId: string,
  metadata: { plan: string; paymentMethod: string; amountRsd: number; activeTo: string | null }
) {
  if (!catalogUsesDatabase()) return;
  try {
    const { prisma } = await import("../../infrastructure/database/client.js");
    await prisma.auditEvent.create({
      data: {
        actorId: /^[0-9a-f-]{36}$/i.test(userId) ? userId : null,
        action: "provider.subscription.payment",
        subjectType: "provider_subscription",
        subjectId: providerId,
        metadata: { ...metadata, simulated: true },
      },
    });
  } catch (error) {
    console.warn("[providers] Subscription payment audit skipped:", (error as Error).message);
  }
}

async function toFleetJson(provider: Awaited<ReturnType<Awaited<ReturnType<typeof getStore>>["findProviderById"]>>) {
  if (!provider) return null;
  const store = await getStore();
  const overlayAvatar = await getProviderAvatar(provider.id);
  const ratingCount = await store.countRatingsForUser(provider.userId);
  const ratingAverage = ratingCount > 0 ? provider.ratingAverage : 0;
  const subscription = await store.getProviderSubscription(provider.id);
  const planActive =
    subscription && (!subscription.activeTo || subscription.activeTo.getTime() > Date.now())
      ? subscription.plan
      : "FREE_CREDITS";
  return {
    id: provider.id,
    userId: provider.userId,
    name: provider.name,
    bio: provider.bio ?? "",
    avatarUrl: overlayAvatar ?? provider.avatarUrl ?? null,
    serviceArea: provider.serviceArea ?? "",
    type: provider.type,
    tier: toProviderTier(provider.type),
    verificationStatus: provider.verificationStatus,
    workStatus: provider.workStatus,
    acceptedCategories: provider.acceptedCategories,
    ratingAverage,
    ratingCount,
    serviceRadiusKm: provider.serviceRadiusKm,
    available: provider.available,
    latitude: provider.latitude,
    longitude: provider.longitude,
    subscriptionPlan: planActive,
    subscriptionZone: subscription?.zoneCode ?? null,
    rankBoost: subscriptionRankBoost(planActive, subscription?.activeTo),
  };
}

function assertSelfProvider(sessionProviderId: string, routeId: string): void {
  if (sessionProviderId !== routeId) {
    const error = new Error("Forbidden");
    error.name = "ProviderForbiddenError";
    throw error;
  }
}

const registerByIp = new Map<string, { count: number; resetAt: number }>();
const registerByPhone = new Map<string, number>();
const REGISTER_IP_WINDOW_MS = 60_000;
const REGISTER_IP_MAX = 5;
const REGISTER_PHONE_COOLDOWN_MS = 60_000;

class ProviderRegisterRateLimitError extends Error {
  constructor() {
    super("Previše pokušaja registracije. Sačekajte minut i pokušajte ponovo.");
    this.name = "ProviderRegisterRateLimitError";
  }
}

function clientIp(req: Request): string {
  if (typeof req.ip === "string" && req.ip.trim()) return req.ip.trim();
  return req.socket.remoteAddress || "unknown";
}

function assertProviderRegisterRateLimit(ip: string, phone: string): void {
  const now = Date.now();
  const lastPhone = registerByPhone.get(phone) ?? 0;
  if (now - lastPhone < REGISTER_PHONE_COOLDOWN_MS) {
    throw new ProviderRegisterRateLimitError();
  }

  let bucket = registerByIp.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + REGISTER_IP_WINDOW_MS };
    registerByIp.set(ip, bucket);
  }
  if (bucket.count >= REGISTER_IP_MAX) {
    throw new ProviderRegisterRateLimitError();
  }

  bucket.count += 1;
  registerByPhone.set(phone, now);
}

async function grantWelcomeBonusIfVerified(providerId: string): Promise<boolean> {
  try {
    await wallet.grantWelcomeBonus(providerId);
    return true;
  } catch (error) {
    console.warn("[providers] Welcome bonus skipped:", (error as Error).message);
    return false;
  }
}

export function registerProviderRoutes(router: Router): void {
  router.post("/api/v1/providers/session", async (req: Request, res: Response) => {
    const parsed = providerLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid provider login input" });
    }

    try {
      const phone = normalizePhone(parsed.data.phone);
      const session = await authenticateProvider(phone, parsed.data.password);
      setProviderSessionCookie(res, session.token, session.expiresAt);
      return res.json({
        expiresAt: session.expiresAt.toISOString(),
        provider: await toFleetJson(session.provider),
        ...(req.header("x-client") === "mobile" ? { sessionToken: session.token } : {}),
      });
    } catch (error) {
      if (error instanceof InvalidProviderCredentialsError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.delete("/api/v1/providers/session", async (req: Request, res: Response) => {
    await revokeProviderSession(
      req.header("cookie") || (req.header("x-provider-token") ? `provider_session=${req.header("x-provider-token")}` : undefined)
    );
    clearProviderSessionCookie(res);
    return res.status(204).send();
  });

  router.get("/api/v1/providers/me", async (req: Request, res: Response) => {
    try {
      let provider = await requireProvider(req);
      if (provider.workStatus === "EN_ROUTE" || provider.workStatus === "ON_SITE") {
        const store = await getStore();
        const requests = await store.listRequestsForProvider(provider.id);
        const activeUrgentJob = requests.some(
          (request) =>
            !request.scheduledAt &&
            ["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(request.status)
        );
        if (!activeUrgentJob) {
          provider = await store.updateProvider(provider.id, {
            workStatus: transitionWorkStatus(provider.workStatus, "ONLINE_AVAILABLE", "job"),
          });
        }
      }
      return res.json(await toFleetJson(provider));
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.post("/api/v1/providers/me/push-subscription", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint.trim() : "";
      if (!endpoint) {
        return res.status(400).json({ error: "endpoint is required" });
      }
      const keys = req.body?.keys && typeof req.body.keys === "object"
        ? {
            p256dh: typeof req.body.keys.p256dh === "string" ? req.body.keys.p256dh : undefined,
            auth: typeof req.body.keys.auth === "string" ? req.body.keys.auth : undefined,
          }
        : undefined;
      const saved = saveProviderPushSubscription(provider.id, { endpoint, keys });
      return res.status(201).json({ ok: true, subscription: saved });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.delete("/api/v1/providers/me/push-subscription", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      removeProviderPushSubscription(provider.id);
      return res.status(204).send();
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/providers/me/requests", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const requests = await store.listRequestsForProvider(provider.id);
      return res.json({
        requests: requests.map((request) => ({
          id: request.id,
          category: request.category,
          status: request.status,
          quoteAmount: request.quoteAmount,
          currency: request.currency,
          latitude: request.latitude,
          longitude: request.longitude,
          scheduledAt: request.scheduledAt?.toISOString() ?? null,
          proposedQuoteStatus: request.proposedQuoteStatus ?? "NONE",
          proposedQuoteAmount: request.proposedQuoteAmount ?? null,
          createdAt: request.createdAt,
          updatedAt: request.updatedAt,
        })),
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/providers/me/calendar", async (req: Request, res: Response) => {
    const fromRaw = typeof req.query.from === "string" ? req.query.from : "";
    const toRaw = typeof req.query.to === "string" ? req.query.to : "";
    const from = fromRaw ? new Date(fromRaw) : null;
    const to = toRaw ? new Date(toRaw) : null;
    if (!from || !to || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      return res.status(400).json({ error: "Potrebni su validni from/to parametri" });
    }

    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const requests = await store.listScheduledRequestsForProvider(provider.id, from, to);
      return res.json({
        from: from.toISOString(),
        to: to.toISOString(),
        appointments: requests.map((request) => ({
          id: request.id,
          category: request.category,
          status: request.status,
          quoteAmount: request.quoteAmount,
          currency: request.currency,
          latitude: request.latitude,
          longitude: request.longitude,
          scheduledAt: request.scheduledAt?.toISOString() ?? null,
          createdAt: request.createdAt,
        })),
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/providers/me/availability", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const windows = await store.listAvailabilityWindows(provider.id);
      const resolved = resolveAvailabilityWindows(windows);
      return res.json({
        windows: resolved,
        isDefault: windows.length === 0,
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.put("/api/v1/providers/me/availability", async (req: Request, res: Response) => {
    const parsed = providerAvailabilitySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid availability input", details: parsed.error.flatten() });
    }

    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const windows = normalizeAvailabilityWindows(parsed.data.windows);
      const saved = await store.replaceAvailabilityWindows(provider.id, windows);
      return res.json({
        windows: resolveAvailabilityWindows(saved),
        isDefault: saved.length === 0,
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/providers/:id/availability", async (req: Request, res: Response) => {
    const providerId = String(req.params.id);
    const fromRaw = typeof req.query.from === "string" ? req.query.from : "";
    const toRaw = typeof req.query.to === "string" ? req.query.to : "";
    const from = fromRaw ? new Date(fromRaw) : new Date();
    const to = toRaw
      ? new Date(toRaw)
      : new Date(from.getTime() + 7 * 24 * 60 * 60_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      return res.status(400).json({ error: "Potrebni su validni from/to parametri" });
    }

    const store = await getStore();
    const provider = await store.findProviderById(providerId);
    if (!provider) return res.status(404).json({ error: "Provider not found" });

    const windows = await store.listAvailabilityWindows(providerId);
    const booked = await store.listBookedScheduleStarts(providerId, from, to);
    const slots = buildAvailableSlots({
      from,
      to,
      windows,
      bookedStarts: booked,
    });

    return res.json({
      providerId,
      from: from.toISOString(),
      to: to.toISOString(),
      windows: resolveAvailabilityWindows(windows),
      isDefault: windows.length === 0,
      slots,
    });
  });

  router.patch("/api/v1/providers/me", async (req: Request, res: Response) => {
    const parsed = providerProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid provider profile input" });
    }

    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      let acceptedCategories = provider.acceptedCategories;
      let nextType = provider.type;
      if (parsed.data.categories) {
        if (parsed.data.categories.length === 0) {
          return res.status(400).json({ error: "Izaberite bar jednu veštinu na profilu." });
        }
        nextType = inferProviderTypeFromJobs(parsed.data.categories);
        acceptedCategories = normalizeAcceptedCategories(nextType, parsed.data.categories);
        normalizeVerticalCodes(parsed.data.verticalCodes, acceptedCategories);
      }
      if (parsed.data.avatarUrl !== undefined) {
        await setProviderAvatar(provider.id, parsed.data.avatarUrl);
      }

      const patch: {
        name?: string;
        bio?: string;
        serviceArea?: string;
        latitude?: number;
        longitude?: number;
        serviceRadiusKm?: number;
        type?: string;
        acceptedCategories?: typeof acceptedCategories;
      } = {};
      if (parsed.data.name !== undefined) patch.name = parsed.data.name;
      if (parsed.data.bio !== undefined) patch.bio = parsed.data.bio;
      if (parsed.data.serviceArea !== undefined) patch.serviceArea = parsed.data.serviceArea;
      if (parsed.data.latitude !== undefined) patch.latitude = parsed.data.latitude;
      if (parsed.data.longitude !== undefined) patch.longitude = parsed.data.longitude;
      if (parsed.data.serviceRadiusKm !== undefined) patch.serviceRadiusKm = parsed.data.serviceRadiusKm;
      if (parsed.data.categories) {
        patch.acceptedCategories = acceptedCategories;
        patch.type = nextType;
      }

      const updated = Object.keys(patch).length > 0
        ? await store.updateProvider(provider.id, patch)
        : provider;
      return res.json(await toFleetJson(updated));
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      if (
        error instanceof ProviderCategoryNotAllowedError ||
        error instanceof UnknownInterventionCodeError
      ) {
        return res.status(403).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/providers/me/services", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const services = await store.listProviderServices(provider.id);
      return res.json({ services: services.map((service) => servicePricingPayload(service)) });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/providers/me/subscription", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const subscription = await store.getProviderSubscription(provider.id);
      const expired = Boolean(subscription?.activeTo && subscription.activeTo.getTime() <= Date.now());
      const plan = !subscription || expired ? "FREE_CREDITS" : subscription.plan;
      return res.json({
        activeFrom: plan === "FREE_CREDITS" ? null : subscription?.activeFrom?.toISOString() ?? null,
        activeTo: plan === "FREE_CREDITS" ? null : subscription?.activeTo?.toISOString() ?? null,
        zoneCode: subscription?.zoneCode ?? null,
        rankBoost: subscriptionRankBoost(plan, subscription?.activeTo),
        ...(await getMonthlyRequestAllowance(provider.id)),
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.put("/api/v1/providers/me/subscription", async (req: Request, res: Response) => {
    const parsed = providerSubscriptionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid subscription input", details: parsed.error.flatten() });
    }
    try {
      const provider = await requireProvider(req);
      const adminSubscriptionChange = Boolean(process.env.CATALOG_ADMIN_KEY?.trim()) && isAdminRequest(req);
      if (!adminSubscriptionChange && parsed.data.plan !== "FREE_CREDITS" && !parsed.data.paymentMethod) {
        return res.status(400).json({
          error: "Za aktivaciju plaćenog plana izaberite način plaćanja: kartica, IPS ili virman.",
          code: "PAYMENT_METHOD_REQUIRED",
        });
      }
      if (!adminSubscriptionChange && parsed.data.plan !== "FREE_CREDITS") {
        // Self-serve demo: allow plan switch without PSP; PRO gets welcome credits top-up once.
        if (parsed.data.plan === "PRO_MONTHLY" || parsed.data.plan === "ZONE_PARTNER") {
          try {
            await wallet.topup(
              provider.id,
              parsed.data.plan === "ZONE_PARTNER" ? 5000 : 3000,
              `sub-bonus:${provider.id}:${parsed.data.plan}`,
              `Bonus krediti za plan ${parsed.data.plan}`
            );
          } catch {
            // idempotent topup may already exist
          }
        }
      }
      const store = await getStore();
      const activeTo = parsed.data.activeTo && adminSubscriptionChange
        ? new Date(parsed.data.activeTo)
        : parsed.data.plan === "FREE_CREDITS"
          ? null
          : new Date(Date.now() + 30 * 24 * 60 * 60_000);
      const subscription = await store.upsertProviderSubscription(provider.id, {
        plan: parsed.data.plan,
        activeFrom: new Date(),
        activeTo,
        zoneCode: parsed.data.zoneCode ?? null,
      });
      if (subscription.plan !== "FREE_CREDITS" && parsed.data.paymentMethod) {
        await recordSubscriptionPayment(provider.id, provider.userId, {
          plan: subscription.plan,
          paymentMethod: parsed.data.paymentMethod,
          amountRsd: subscription.plan === "ZONE_PARTNER" ? 3990 : 1990,
          activeTo: subscription.activeTo?.toISOString() ?? null,
        });
      }
      return res.json({
        plan: subscription.plan,
        activeFrom: subscription.activeFrom.toISOString(),
        activeTo: subscription.activeTo?.toISOString() ?? null,
        zoneCode: subscription.zoneCode ?? null,
        rankBoost: subscriptionRankBoost(subscription.plan, subscription.activeTo),
        paymentMethod: parsed.data.paymentMethod ?? null,
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.post("/api/v1/providers/me/services", async (req: Request, res: Response) => {
    const parsed = providerServiceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid provider service input" });
    }
    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      if (parsed.data.jobTypeCode) {
        const job = findCatalogJobType(parsed.data.jobTypeCode);
        if (!job) {
          return res.status(422).json({ error: `Unknown job type: ${parsed.data.jobTypeCode}` });
        }
        if (!provider.acceptedCategories.includes(job.code)) {
          return res.status(403).json({ error: `Provider cannot offer job type ${job.code}` });
        }
      }
      const service = await store.createProviderService({
        providerId: provider.id,
        jobTypeCode: parsed.data.jobTypeCode,
        name: parsed.data.name,
        description: parsed.data.description,
        priceRsd: parsed.data.priceRsd,
        priceToRsd: parsed.data.priceToRsd,
        pricingModel: parsed.data.pricingModel ?? "FIXED",
        includesNote: parsed.data.includesNote,
        excludesNote: parsed.data.excludesNote,
        active: parsed.data.active,
      });
      return res.status(201).json(servicePricingPayload(service));
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.patch("/api/v1/providers/me/services/:serviceId", async (req: Request, res: Response) => {
    const parsed = providerServiceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid provider service input" });
    }
    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      if (parsed.data.active === true) {
        const existing = (await store.listProviderServices(provider.id)).find(
          (item) => item.id === String(req.params.serviceId)
        );
        if (existing?.jobTypeId) {
          const job = listCatalogJobTypes(undefined, true).find((item) => item.id === existing.jobTypeId);
          if (job && job.status !== "ACTIVE") {
            return res.status(409).json({
              error: job.status === "PENDING"
                ? "Usluga čeka odobrenje predložene stavke kataloga."
                : "Usluga je vezana za stavku kataloga koja nije aktivna.",
            });
          }
        }
      }
      const service = await store.updateProviderService(
        provider.id,
        String(req.params.serviceId),
        parsed.data
      );
      if (!service) return res.status(404).json({ error: "Service not found" });
      return res.json(service);
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.delete("/api/v1/providers/me/services/:serviceId", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const deleted = await store.deleteProviderService(provider.id, String(req.params.serviceId));
      if (!deleted) return res.status(404).json({ error: "Service not found" });
      return res.status(204).send();
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/providers", async (req: Request, res: Response) => {
    const store = await getStore();
    const all = String(req.query.all) === "true";
    if (all && !isAdminRequest(req)) {
      return res.status(403).json({ error: "Admin authorization required" });
    }
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "";
    const providers = all
      ? await store.listProviders()
      : await store.findVerifiedAvailableProviders();
    const filtered = statusFilter && all
      ? providers.filter((provider) => provider.verificationStatus === statusFilter)
      : providers;
    const activeSessionIds = all
      ? new Set(await store.listActiveProviderSessionIds())
      : null;
    const mapped = await Promise.all(filtered.map(async (provider) => {
      const base = await toFleetJson(provider);
      if (!all || !base) return base;
      return {
        ...base,
        phone: provider.phone ?? null,
        createdAt: provider.createdAt?.toISOString() ?? null,
        sessionActive: activeSessionIds?.has(provider.id) ?? false,
      };
    }));
    // Admin lista: objekat sa phone/createdAt. Javni listing ostaje niz (kompatibilnost).
    return res.json(all ? { providers: mapped } : mapped);
  });

  router.get("/api/v1/providers/catalog", async (req: Request, res: Response) => {
    const store = await getStore();
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const providers = await store.findVerifiedAvailableProviders();
    const catalog = await Promise.all(providers.map(async (provider) => ({
      provider: await toFleetJson(provider),
      services: (await store.listProviderServices(provider.id))
        .filter((service) => service.active)
        .map((service) => servicePricingPayload(service)),
    })));

    const withServices = catalog
      .filter((item) => item.provider && item.services.length > 0)
      .sort((left, right) => {
        const boostDiff = (right.provider?.rankBoost ?? 0) - (left.provider?.rankBoost ?? 0);
        if (boostDiff !== 0) return boostDiff;
        return (right.provider?.ratingAverage ?? 0) - (left.provider?.ratingAverage ?? 0);
      });
    if (!category) {
      return res.json({ providers: withServices });
    }

    try {
      const catalogJob = findCatalogJobType(category);
      let code: string;
      let label: string;
      if (catalogJob) {
        code = catalogJob.code;
        label = catalogJob.label.toLowerCase();
      } else {
        code = resolveInterventionCode(category);
        label = code.toLowerCase();
      }

      const serviceMatchesCategory = (serviceName: string) => {
        const normalized = serviceName.trim().toLowerCase();
        if (!normalized) return false;
        if (normalized === label || normalized === code.toLowerCase()) return true;
        if (label && (normalized.includes(label) || label.includes(normalized))) return true;
        return false;
      };

      return res.json({
        providers: withServices.filter((item) => {
          if (!canAcceptCategory(item.provider!, category)) return false;
          return item.services.some((service) => serviceMatchesCategory(service.name));
        }),
      });
    } catch (error) {
      if (error instanceof UnknownInterventionCodeError) {
        return res.status(422).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/providers/me/offers", async (req: Request, res: Response) => {
    try {
      const provider = await requireProvider(req);
      const store = await getStore();
      const allowance = await getMonthlyRequestAllowance(provider.id);
      const offers = allowance.reached ? [] : await store.listPendingOffersForProvider(provider.id);
      return res.json({
        offers: offers.map((offer) => ({
          id: offer.id,
          requestId: offer.requestId,
          expiresAt: offer.expiresAt,
          request: {
            id: offer.request.id,
            category: offer.request.category,
            quoteAmount: offer.request.quoteAmount,
            currency: offer.request.currency,
            etaMinutes: offer.request.etaMinutes,
            latitude: offer.request.latitude,
            longitude: offer.request.longitude,
            scheduledAt: offer.request.scheduledAt?.toISOString() ?? null,
            mode: offer.request.scheduledAt ? "scheduled" : "urgent",
            trackingEnabled: !offer.request.scheduledAt,
            intakePhotoCount: offer.request.intakePhotos?.length ?? 0,
            intakePhotos: (offer.request.intakePhotos ?? []).slice(0, 3),
            intakeAnswers: offer.request.intakeAnswers ?? null,
            proposedQuoteStatus: offer.request.proposedQuoteStatus ?? "NONE",
            proposedQuoteAmount: offer.request.proposedQuoteAmount ?? null,
            createdAt: offer.request.createdAt,
          },
        })),
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.post("/api/v1/providers/register", async (req: Request, res: Response) => {
    const parsed = providerRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid provider registration input",
        details: parsed.error.flatten(),
      });
    }

    let phone: string;
    try {
      phone = normalizePhone(parsed.data.phone);
    } catch (error) {
      if (error instanceof InvalidPhoneError) {
        return res.status(400).json({ error: error.message });
      }
      throw error;
    }

    if (process.env.NODE_ENV !== "test") {
      try {
        assertProviderRegisterRateLimit(clientIp(req), phone);
      } catch (error) {
        if (error instanceof ProviderRegisterRateLimitError) {
          return res.status(429).json({ error: error.message });
        }
        throw error;
      }
    }

    const store = await getStore();
    if (await store.findProviderByPhone(phone)) {
      return res.status(409).json({ error: "Provider with this phone number already exists." });
    }
    let acceptedCategories: ReturnType<typeof normalizeAcceptedCategories> = [];
    let type = parsed.data.type ?? "ROADSIDE_HELPER";
    try {
      if (parsed.data.categories?.length) {
        type = parsed.data.type ?? inferProviderTypeFromJobs(parsed.data.categories);
        acceptedCategories = normalizeAcceptedCategories(type, parsed.data.categories);
        normalizeVerticalCodes(parsed.data.verticalCodes, acceptedCategories);
      } else if (parsed.data.verticalCodes?.length) {
        return res.status(400).json({
          error: "Izaberite bar jedan posao unutar izabranih delatnosti.",
        });
      }
    } catch (error) {
      if (
        error instanceof ProviderCategoryNotAllowedError ||
        error instanceof UnknownInterventionCodeError
      ) {
        return res.status(403).json({ error: error.message });
      }
      throw error;
    }

    // Samo eksplicitno "true" — inače PENDING + admin verify (i u developmentu).
    const autoVerify = process.env.PROVIDER_AUTO_VERIFY === "true";

    const created = await store.createProvider({
      userId: randomUUID(),
      phone,
      name: parsed.data.name.trim(),
      bio: parsed.data.bio,
      serviceArea: parsed.data.serviceArea,
      passwordHash: await hashProviderPassword(parsed.data.password),
      type,
      verificationStatus: autoVerify ? "VERIFIED" : "PENDING",
      workStatus: "OFFLINE",
      acceptedCategories,
      ratingAverage: 0,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      serviceRadiusKm: parsed.data.serviceRadiusKm,
    });

    // Welcome bonus samo za VERIFIED (admin verify ili eksplicitni auto-verify).
    const welcomeBonusGranted = autoVerify
      ? await grantWelcomeBonusIfVerified(created.id)
      : false;

    const session = await createProviderSession(created);
    setProviderSessionCookie(res, session.token, session.expiresAt);
    return res.status(201).json({
      ...(await toFleetJson(created)),
      expiresAt: session.expiresAt.toISOString(),
      phone,
      welcomeBonusRsd: welcomeBonusGranted ? wallet.WELCOME_BONUS_RSD : 0,
      message: autoVerify
        ? acceptedCategories.length
          ? welcomeBonusGranted
            ? `Nalog je kreiran. Dobili ste ${wallet.WELCOME_BONUS_RSD.toLocaleString("sr-Latn-RS")} RSD welcome bonus. Objavi cene za izabrane poslove da biste primali zahteve.`
            : "Nalog je kreiran. Objavi cene za izabrane poslove da biste primali zahteve."
          : welcomeBonusGranted
            ? `Nalog je kreiran. Dobili ste ${wallet.WELCOME_BONUS_RSD.toLocaleString("sr-Latn-RS")} RSD welcome bonus. Dopunite profil sa bar jednom veštinom da primate zahteve.`
            : "Nalog je kreiran. Dopunite profil sa bar jednom veštinom da primate zahteve."
        : "Nalog je kreiran i čeka verifikaciju administratora. Welcome bonus stiže tek posle odobrenja.",
    });
  });

  router.get("/api/v1/providers/:id/services", async (req: Request, res: Response) => {
    const store = await getStore();
    const provider = await store.findProviderById(String(req.params.id));
    if (!provider) return res.status(404).json({ error: "Provider not found" });
    const services = (await store.listProviderServices(provider.id))
      .filter((service) => service.active);
    return res.json({ services });
  });

  router.get("/api/v1/providers/:id", async (req: Request, res: Response) => {
    const store = await getStore();
    const provider = await store.findProviderById(String(req.params.id));
    if (!provider) return res.status(404).json({ error: "Provider not found" });
    return res.json(await toFleetJson(provider));
  });

  router.post("/api/v1/providers/:id/status", async (req: Request, res: Response) => {
    const parsed = providerWorkStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid provider status input",
        details: parsed.error.flatten(),
      });
    }

    try {
      const sessionProvider = await requireProvider(req);
      assertSelfProvider(sessionProvider.id, String(req.params.id));

      const store = await getStore();
      const provider = await store.findProviderById(sessionProvider.id);
      if (!provider) return res.status(404).json({ error: "Provider not found" });

      if (parsed.data.status === "ONLINE_AVAILABLE" && provider.verificationStatus !== "VERIFIED") {
        throw new ProviderNotVerifiedError(provider.id);
      }
      const next = transitionWorkStatus(provider.workStatus, parsed.data.status, "manual");
      const updated = await store.updateProvider(provider.id, {
        workStatus: next,
        available: workStatusToAvailable(next),
      });
      return res.json(await toFleetJson(updated));
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      if ((error as Error).name === "ProviderForbiddenError") {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (error instanceof ProviderNotVerifiedError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof InvalidProviderStatusTransitionError) {
        return res.status(409).json({ error: error.message });
      }
      throw error;
    }
  });

  router.put("/api/v1/providers/:id/categories", async (req: Request, res: Response) => {
    const parsed = providerCategoriesSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid provider categories input",
        details: parsed.error.flatten(),
      });
    }

    try {
      const sessionProvider = await requireProvider(req);
      assertSelfProvider(sessionProvider.id, String(req.params.id));

      const store = await getStore();
      const provider = await store.findProviderById(sessionProvider.id);
      if (!provider) return res.status(404).json({ error: "Provider not found" });

      const acceptedCategories = parsed.data.categories.length
        ? normalizeAcceptedCategories(
            inferProviderTypeFromJobs(parsed.data.categories),
            parsed.data.categories
          )
        : [];
      const nextType = parsed.data.categories.length
        ? inferProviderTypeFromJobs(acceptedCategories)
        : provider.type;
      normalizeVerticalCodes(parsed.data.verticalCodes, acceptedCategories);
      const updated = await store.updateProvider(provider.id, {
        acceptedCategories,
        type: nextType,
      });
      return res.json(await toFleetJson(updated));
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      if ((error as Error).name === "ProviderForbiddenError") {
        return res.status(403).json({ error: "Forbidden" });
      }
      if (
        error instanceof ProviderCategoryNotAllowedError ||
        error instanceof UnknownInterventionCodeError
      ) {
        return res.status(403).json({ error: error.message });
      }
      throw error;
    }
  });

  router.post("/api/v1/providers/:id/verify", async (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({ error: "Admin authorization required" });
    }

    const decision = providerVerifySchema.safeParse(req.body);
    if (!decision.success) {
      return res.status(400).json({ error: "Decision must be VERIFIED or REJECTED" });
    }

    const store = await getStore();
    const provider = await store.findProviderById(String(req.params.id));
    if (!provider) return res.status(404).json({ error: "Provider not found" });

    const updated = await store.updateProvider(provider.id, {
      verificationStatus: decision.data.decision,
      workStatus:
        decision.data.decision === "VERIFIED" ? provider.workStatus : "OFFLINE",
    });

    let welcomeBonusGranted = false;
    if (decision.data.decision === "VERIFIED" && provider.verificationStatus !== "VERIFIED") {
      welcomeBonusGranted = await grantWelcomeBonusIfVerified(updated.id);
    }

    return res.json({
      id: updated.id,
      verificationStatus: updated.verificationStatus,
      workStatus: updated.workStatus,
      welcomeBonusRsd: welcomeBonusGranted ? wallet.WELCOME_BONUS_RSD : 0,
    });
  });

  router.post("/api/v1/providers/:id/location", async (req: Request, res: Response) => {
    const lat = Number(req.body?.latitude);
    const lng = Number(req.body?.longitude);
    const headingRaw = req.body?.heading;
    const heading =
      headingRaw === undefined || headingRaw === null
        ? undefined
        : Number(headingRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: "latitude and longitude are required" });
    }
    try {
      const sessionProvider = await requireProvider(req);
      assertSelfProvider(sessionProvider.id, String(req.params.id));
      const store = await getStore();
      const updated = await store.updateProvider(sessionProvider.id, {
        latitude: lat,
        longitude: lng,
      });
      setProviderLocationMeta(sessionProvider.id, {
        heading: Number.isFinite(heading) ? heading : undefined,
      });
      return res.json(await toFleetJson(updated));
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      if ((error as Error).name === "ProviderForbiddenError") {
        return res.status(403).json({ error: "Forbidden" });
      }
      throw error;
    }
  });
}
