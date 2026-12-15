import type { Request, Response, Router } from "express";
import { z } from "zod";
import * as walletService from "../../domain/wallet.service.js";
import { InsufficientCreditsError } from "../../domain/wallet.service.js";

const topupSchema = z.object({
  providerId: z.string().min(1),
  amountRsd: z.number().positive().max(100_000),
  idempotencyKey: z.string().min(8).max(255),
  note: z.string().optional(),
});

export function registerWalletRoutes(router: Router): void {

  // GET /api/v1/wallet/:providerId
  router.get("/api/v1/wallet/:providerId", async (req: Request, res: Response) => {
    try {
      const snapshot = await walletService.getWalletSnapshot(String(req.params.providerId));
      return res.json(snapshot);
    } catch {
      return res.status(404).json({ error: "Wallet not found" });
    }
  });

  router.get("/api/v1/wallet/:providerId/ledger", async (req: Request, res: Response) => {
    const ledger = await walletService.getLedgerForProvider(String(req.params.providerId));
    return res.json({ providerId: String(req.params.providerId), entries: ledger });
  });

  // POST /api/v1/wallet/topup
  router.post("/api/v1/wallet/topup", async (req: Request, res: Response) => {
    const parsed = topupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid topup input", details: parsed.error.flatten() });
    }
    const { providerId, amountRsd, idempotencyKey, note } = parsed.data;
    const snapshot = await walletService.topup(providerId, amountRsd, idempotencyKey, note);
    return res.status(201).json(snapshot);
  });

  // POST /api/v1/wallet/:providerId/welcome-bonus
  router.post("/api/v1/wallet/:providerId/welcome-bonus", async (req: Request, res: Response) => {
    try {
      const snapshot = await walletService.grantWelcomeBonus(String(req.params.providerId));
      return res.json(snapshot);
    } catch (e) {
      if (e instanceof InsufficientCreditsError) return res.status(402).json({ error: (e as Error).message });
      throw e;
    }
  });
}
