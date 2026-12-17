export type ProviderType = "roadside-helper" | "professional";

export interface Coordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export type { Quote, PriceBreakdown, InterventionCode, ProviderTier, PriceZone } from "./pricing.js";
export {
  calculatePrice,
  quoteForCategory,
  resolveInterventionCode,
  INTERVENTION_RULES,
  ProviderTierNotAllowedError,
  UnknownInterventionCodeError,
} from "./pricing.js";

export interface CreateRequestInput {
  category: string;
  description?: string;
  location: Coordinates;
  paymentMethodId?: string;
  scheduledAt?: string;
}
