import type { ServicePricingModel } from "../infrastructure/store.js";

export function formatServicePriceLabel(service: {
  priceRsd: number;
  priceToRsd?: number;
  pricingModel?: ServicePricingModel;
}): string {
  const model = service.pricingModel ?? "FIXED";
  const from = service.priceRsd.toLocaleString("sr-Latn-RS");
  if (model === "FROM") return `od ${from} RSD`;
  if (model === "RANGE" && service.priceToRsd != null) {
    return `${from}–${service.priceToRsd.toLocaleString("sr-Latn-RS")} RSD`;
  }
  return `${from} RSD`;
}

export function servicePricingPayload(service: {
  id: string;
  name: string;
  description?: string;
  priceRsd: number;
  priceToRsd?: number;
  pricingModel?: ServicePricingModel;
  includesNote?: string;
  excludesNote?: string;
  active?: boolean;
}) {
  return {
    id: service.id,
    name: service.name,
    description: service.description,
    priceRsd: service.priceRsd,
    priceToRsd: service.priceToRsd ?? null,
    pricingModel: service.pricingModel ?? "FIXED",
    includesNote: service.includesNote ?? null,
    excludesNote: service.excludesNote ?? null,
    priceLabel: formatServicePriceLabel(service),
    active: service.active ?? true,
  };
}

export function subscriptionRankBoost(plan: string | null | undefined, activeTo?: Date | null): number {
  if (!plan) return 0;
  if (activeTo && activeTo.getTime() < Date.now()) return 0;
  if (plan === "ZONE_PARTNER") return 3;
  if (plan === "PRO_MONTHLY") return 2;
  return 0;
}
