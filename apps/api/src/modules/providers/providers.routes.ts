import type { Request, Response, Router } from "express";
import { randomUUID } from "node:crypto";
import { UnknownInterventionCodeError } from "@pomoc-na-putu/shared";
import { getStore } from "../../infrastructure/store.js";
import { normalizePhone, InvalidPhoneError } from "../../domain/auth.service.js";
import {
  InvalidProviderStatusTransitionError,
  ProviderCategoryNotAllowedError,
  ProviderNotVerifiedError,
  defaultCategoriesForType,
  normalizeAcceptedCategories,
  toProviderTier,
  transitionWorkStatus,
  workStatusToAvailable,
} from "../../domain/provider-fleet.service.js";
import * as wallet from "../../domain/wallet.service.js";
import {
  providerCategoriesSchema,
  providerRegisterSchema,
  providerVerifySchema,
  providerWorkStatusSchema,
} from "../schemas.js";

function toFleetJson(provider: Awaited<ReturnType<Awaited<ReturnType<typeof getStore>>["findProviderById"]>>) {
  if (!provider) return null;
  return {
    id: provider.id,
    userId: provider.userId,
    name: provider.name,
    type: provider.type,
    tier: toProviderTier(provider.type),
    verificationStatus: provider.verificationStatus,
    workStatus: provider.workStatus,
    acceptedCategories: provider.acceptedCategories,
    ratingAverage: provider.ratingAverage,
    serviceRadiusKm: provider.serviceRadiusKm,
    available: provider.available,
    latitude: provider.latitude,
    longitude: provider.longitude,
  };
}

export function registerProviderRoutes(router: Router): void {
  router.get("/api/v1/providers", async (req: Request, res: Response) => {
    const store = await getStore();
    const all = String(req.query.all) === "true";
    const providers = all
      ? await store.listProviders()
      : await store.findVerifiedAvailableProviders();
    return res.json(providers.map((p) => toFleetJson(p)));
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

    const store = await getStore();
    const type = parsed.data.type;
    let acceptedCategories;
    try {
      acceptedCategories = parsed.data.categories?.length
        ? normalizeAcceptedCategories(type, parsed.data.categories)
        : defaultCategoriesForType(type);
    } catch (error) {
      if (
        error instanceof ProviderCategoryNotAllowedError ||
        error instanceof UnknownInterventionCodeError
      ) {
        return res.status(403).json({ error: error.message });
      }
      throw error;
    }

    // MVP: instant verification so newly registered helpers can go online.
    // Production would keep PENDING until admin document review.
    const autoVerify = process.env.PROVIDER_AUTO_VERIFY !== "false";

    const created = await store.createProvider({
      userId: randomUUID(),
      name: parsed.data.name.trim(),
      type,
      verificationStatus: autoVerify ? "VERIFIED" : "PENDING",
      workStatus: "OFFLINE",
      acceptedCategories,
      ratingAverage: 5,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      serviceRadiusKm: parsed.data.serviceRadiusKm,
    });

    await wallet.grantWelcomeBonus(created.userId).catch(() => undefined);

    return res.status(201).json({
      ...toFleetJson(created),
      phone,
      message: autoVerify
        ? "Nalog je kreiran i odmah verifikovan. Uključite dostupnost da primate zahteve."
        : "Nalog je kreiran i čeka verifikaciju administratora.",
    });
  });

  router.get("/api/v1/providers/:id", async (req: Request, res: Response) => {
    const store = await getStore();
    const provider = await store.findProviderById(String(req.params.id));
    if (!provider) return res.status(404).json({ error: "Provider not found" });
    return res.json(toFleetJson(provider));
  });

  router.post("/api/v1/providers/:id/status", async (req: Request, res: Response) => {
    const parsed = providerWorkStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid provider status input",
        details: parsed.error.flatten(),
      });
    }

    const store = await getStore();
    const provider = await store.findProviderById(String(req.params.id));
    if (!provider) return res.status(404).json({ error: "Provider not found" });

    try {
      if (parsed.data.status === "ONLINE_AVAILABLE" && provider.verificationStatus !== "VERIFIED") {
        throw new ProviderNotVerifiedError(provider.id);
      }
      const next = transitionWorkStatus(provider.workStatus, parsed.data.status, "manual");
      const updated = await store.updateProvider(provider.id, {
        workStatus: next,
        available: workStatusToAvailable(next),
      });
      return res.json(toFleetJson(updated));
    } catch (error) {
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

    const store = await getStore();
    const provider = await store.findProviderById(String(req.params.id));
    if (!provider) return res.status(404).json({ error: "Provider not found" });

    try {
      const acceptedCategories = parsed.data.categories.length
        ? normalizeAcceptedCategories(provider.type, parsed.data.categories)
        : defaultCategoriesForType(provider.type);
      const updated = await store.updateProvider(provider.id, { acceptedCategories });
      return res.json(toFleetJson(updated));
    } catch (error) {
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
    return res.json({
      id: updated.id,
      verificationStatus: updated.verificationStatus,
      workStatus: updated.workStatus,
    });
  });

  router.post("/api/v1/providers/:id/location", async (req: Request, res: Response) => {
    const lat = Number(req.body?.latitude);
    const lng = Number(req.body?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: "latitude and longitude are required" });
    }
    const store = await getStore();
    const provider = await store.findProviderById(String(req.params.id));
    if (!provider) return res.status(404).json({ error: "Provider not found" });
    const updated = await store.updateProvider(provider.id, {
      latitude: lat,
      longitude: lng,
    });
    return res.json(toFleetJson(updated));
  });
}
