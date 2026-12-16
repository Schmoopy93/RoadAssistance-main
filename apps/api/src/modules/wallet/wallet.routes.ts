import type { Request, Response, Router } from "express";
import { z } from "zod";
import * as walletService from "../../domain/wallet.service.js";
import { isInsufficientCreditsError } from "../../domain/wallet.service.js";
import { ProviderSessionError } from "../../domain/provider-auth.service.js";
import { assertAdmin, isAdminRequest } from "../../http/admin-auth.js";
import { requireProvider } from "../../http/session-auth.js";
import { getStore } from "../../infrastructure/store.js";

const adminTopupSchema = z.object({
  amountRsd: z.number().positive().max(100_000),
  idempotencyKey: z.string().min(8).max(255),
  note: z.string().optional(),
  providerId: z.string().min(1),
});

const selfTopupSchema = z.object({
  amountRsd: z.number().positive().max(100_000),
  method: z.enum(["CARD", "IPS", "BANK_TRANSFER"]),
  idempotencyKey: z.string().min(8).max(255),
});

function methodLabel(method: "CARD" | "IPS" | "BANK_TRANSFER"): string {
  if (method === "CARD") return "kartica";
  if (method === "IPS") return "IPS";
  return "virman";
}

/** Majstor dopunjuje sopstveni novčanik (demo checkout dok nema pravog PSP-a). */
async function handleSelfTopup(req: Request, res: Response): Promise<Response> {
  const parsed = selfTopupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid topup input", details: parsed.error.flatten() });
  }

  try {
    const sessionProvider = await requireProvider(req);
    const snapshot = await walletService.topup(
      sessionProvider.id,
      parsed.data.amountRsd,
      parsed.data.idempotencyKey,
      `Dopuna preko ${methodLabel(parsed.data.method)}`
    );
    return res.status(201).json({
      ...snapshot,
      method: parsed.data.method,
      settlement: "simulated",
    });
  } catch (error) {
    if (error instanceof ProviderSessionError) {
      return res.status(401).json({ error: error.message });
    }
    throw error;
  }
}

export function registerWalletRoutes(router: Router): void {
  router.post("/api/v1/wallet/me/topup", (req, res) => {
    void handleSelfTopup(req, res);
  });

  // Alias — stariji klijent / simulate path
  router.post("/api/v1/wallet/me/topup/simulate", (req, res) => {
    void handleSelfTopup(req, res);
  });
  router.post("/api/v1/wallet/topup/simulate", (req, res) => {
    void handleSelfTopup(req, res);
  });

  // Admin ops topup ILI majstor dopunjuje sopstveni novčanik (stari klijent bez /me/topup).
  router.post("/api/v1/wallet/topup", async (req: Request, res: Response) => {
    if (isAdminRequest(req)) {
      const parsed = adminTopupSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid topup input", details: parsed.error.flatten() });
      }
      const snapshot = await walletService.topup(
        parsed.data.providerId,
        parsed.data.amountRsd,
        parsed.data.idempotencyKey,
        parsed.data.note
      );
      return res.status(201).json(snapshot);
    }

    const legacySelf = z.object({
      amountRsd: z.number().positive().max(100_000),
      idempotencyKey: z.string().min(8).max(255),
      note: z.string().optional(),
      providerId: z.string().min(1).optional(),
      method: z.enum(["CARD", "IPS", "BANK_TRANSFER"]).optional(),
    }).safeParse(req.body);
    if (!legacySelf.success) {
      return res.status(400).json({ error: "Invalid topup input", details: legacySelf.error.flatten() });
    }

    try {
      const sessionProvider = await requireProvider(req);
      if (
        legacySelf.data.providerId
        && legacySelf.data.providerId !== sessionProvider.id
      ) {
        return res.status(403).json({ error: "Forbidden" });
      }
      const method = legacySelf.data.method ?? "CARD";
      const snapshot = await walletService.topup(
        sessionProvider.id,
        legacySelf.data.amountRsd,
        legacySelf.data.idempotencyKey,
        legacySelf.data.note ?? `Dopuna preko ${methodLabel(method)}`
      );
      return res.status(201).json({
        ...snapshot,
        method,
        settlement: "simulated",
      });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.get("/api/v1/wallet/:providerId", async (req: Request, res: Response) => {
    try {
      if (!isAdminRequest(req)) {
        const sessionProvider = await requireProvider(req);
        if (sessionProvider.id !== String(req.params.providerId)) {
          return res.status(403).json({ error: "Forbidden" });
        }
      }
      const snapshot = await walletService.getWalletSnapshot(String(req.params.providerId));
      return res.json(snapshot);
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      return res.status(404).json({ error: "Wallet not found" });
    }
  });

  router.get("/api/v1/wallet/:providerId/ledger", async (req: Request, res: Response) => {
    try {
      if (!isAdminRequest(req)) {
        const sessionProvider = await requireProvider(req);
        if (sessionProvider.id !== String(req.params.providerId)) {
          return res.status(403).json({ error: "Forbidden" });
        }
      }
      const ledger = await walletService.getLedgerForProvider(String(req.params.providerId));
      return res.json({ providerId: String(req.params.providerId), entries: ledger });
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.post("/api/v1/wallet/:providerId/welcome-bonus", async (req: Request, res: Response) => {
    try {
      assertAdmin(req);
    } catch {
      return res.status(403).json({ error: "Admin authorization required" });
    }

    try {
      const providerId = String(req.params.providerId);
      const store = await getStore();
      const provider = await store.findProviderById(providerId);
      if (!provider) {
        return res.status(404).json({ error: "Provider not found" });
      }
      if (provider.verificationStatus !== "VERIFIED") {
        return res.status(403).json({ error: "Welcome bonus requires a verified provider" });
      }
      const snapshot = await walletService.grantWelcomeBonus(providerId);
      return res.json(snapshot);
    } catch (e) {
      if (isInsufficientCreditsError(e)) {
        return res.status(402).json({ error: (e as Error).message });
      }
      throw e;
    }
  });
}
