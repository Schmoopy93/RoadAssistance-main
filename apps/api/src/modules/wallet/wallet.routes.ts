import type { Request, Response, Router } from "express";
import { z } from "zod";
import * as walletService from "../../domain/wallet.service.js";
import { isInsufficientCreditsError } from "../../domain/wallet.service.js";
import { ProviderSessionError } from "../../domain/provider-auth.service.js";
import { isAdminRequest } from "../../http/admin-auth.js";
import { requireProvider } from "../../http/session-auth.js";

const topupSchema = z.object({
  amountRsd: z.number().positive().max(100_000),
  idempotencyKey: z.string().min(8).max(255),
  note: z.string().optional(),
  providerId: z.string().min(1).optional(),
});

export function registerWalletRoutes(router: Router): void {
  router.get("/api/v1/wallet/:providerId", async (req: Request, res: Response) => {
    try {
      const sessionProvider = await requireProvider(req);
      if (sessionProvider.id !== String(req.params.providerId) && !isAdminRequest(req)) {
        return res.status(403).json({ error: "Forbidden" });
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
      const sessionProvider = await requireProvider(req);
      if (sessionProvider.id !== String(req.params.providerId) && !isAdminRequest(req)) {
        return res.status(403).json({ error: "Forbidden" });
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

  router.post("/api/v1/wallet/topup", async (req: Request, res: Response) => {
    const parsed = topupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid topup input", details: parsed.error.flatten() });
    }

    try {
      let providerId: string;
      if (isAdminRequest(req) && parsed.data.providerId) {
        providerId = parsed.data.providerId;
      } else {
        const sessionProvider = await requireProvider(req);
        providerId = sessionProvider.id;
      }
      const snapshot = await walletService.topup(
        providerId,
        parsed.data.amountRsd,
        parsed.data.idempotencyKey,
        parsed.data.note
      );
      return res.status(201).json(snapshot);
    } catch (error) {
      if (error instanceof ProviderSessionError) {
        return res.status(401).json({ error: error.message });
      }
      throw error;
    }
  });

  router.post("/api/v1/wallet/:providerId/welcome-bonus", async (req: Request, res: Response) => {
    try {
      const sessionProvider = await requireProvider(req);
      if (sessionProvider.id !== String(req.params.providerId) && !isAdminRequest(req)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      const snapshot = await walletService.grantWelcomeBonus(String(req.params.providerId));
      return res.json(snapshot);
    } catch (e) {
      if (e instanceof ProviderSessionError) {
        return res.status(401).json({ error: e.message });
      }
      if (isInsufficientCreditsError(e)) {
        return res.status(402).json({ error: (e as Error).message });
      }
      throw e;
    }
  });
}
