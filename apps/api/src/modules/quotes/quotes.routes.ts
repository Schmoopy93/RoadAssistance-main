import type { Request, Response, Router } from "express";
import { getPriceQuote, getAllowedTiers } from "../../domain/pricing.service.js";
import {
  ProviderTierNotAllowedError,
  UnknownInterventionCodeError,
} from "@pomoc-na-putu/shared";
import { quoteSchema } from "../schemas.js";

export function registerQuoteRoutes(router: Router): void {
  router.post("/api/v1/quotes", (req: Request, res: Response) => {
    const parsed = quoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid quote input", details: parsed.error.flatten() });
    }

    const { category, location } = parsed.data;
    try {
      const { breakdown, summary } = getPriceQuote(category, location.latitude, location.longitude);

      return res.json({
      amount: breakdown.totalRsd,
      currency: breakdown.currency,
      etaMinutes: breakdown.etaMinutes,
      breakdown: {
        code: breakdown.code,
        baseFeeRsd: breakdown.baseFeeRsd,
        zone: breakdown.zone,
        zoneMultiplier: breakdown.zoneMultiplier,
        isNight: breakdown.isNight,
        nightMultiplier: breakdown.nightMultiplier,
      },
      surchargeNote: breakdown.surchargeNote ?? null,
      allowedTiers: getAllowedTiers(category),
        summary,
      });
    } catch (error) {
      if (
        error instanceof UnknownInterventionCodeError ||
        error instanceof ProviderTierNotAllowedError
      ) {
        return res.status(422).json({ error: error.message });
      }
      throw error;
    }
  });
}
