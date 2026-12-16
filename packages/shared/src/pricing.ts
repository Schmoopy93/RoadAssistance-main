// ─── Intervention categories ──────────────────────────────────────────────────

export type InterventionCode =
  | "JUMP_START"
  | "TIRE_ASSIST"
  | "FUEL_DELIVERY"
  | "LOCKOUT"
  | "TOW_OTHER"
  | "MECHANIC"
  | "ACCIDENT"
  | "ELECTRICAL";

export type ProviderTier = "P2P_HELPER" | "PRO_PARTNER";

export type PriceZone = "URBAN" | "SUBURBAN" | "HIGHWAY" | "MOTORWAY";

export interface InterventionRule {
  code: InterventionCode;
  label: string;
  allowedTiers: ProviderTier[];
  baseFeeRsd: number;
  /** Extra note shown to customer before confirmation */
  surchargeNote?: string;
  etaMinutes: { p2p: number; pro: number };
}

export const INTERVENTION_RULES: Record<InterventionCode, InterventionRule> = {
  JUMP_START: {
    code: "JUMP_START",
    label: "Paljenje na kablove",
    allowedTiers: ["P2P_HELPER", "PRO_PARTNER"],
    baseFeeRsd: 1500,
    etaMinutes: { p2p: 20, pro: 15 },
  },
  TIRE_ASSIST: {
    code: "TIRE_ASSIST",
    label: "Pukla guma / zamena točka",
    allowedTiers: ["P2P_HELPER", "PRO_PARTNER"],
    baseFeeRsd: 1800,
    surchargeNote: "Krpljenje ili nova guma se doplaćuje uz saglasnost",
    etaMinutes: { p2p: 25, pro: 20 },
  },
  FUEL_DELIVERY: {
    code: "FUEL_DELIVERY",
    label: "Nestalo gorivo",
    allowedTiers: ["P2P_HELPER", "PRO_PARTNER"],
    baseFeeRsd: 800,
    surchargeNote: "Cena goriva (5L/10L) se naplaćuje posebno po dogovoru",
    etaMinutes: { p2p: 25, pro: 20 },
  },
  LOCKOUT: {
    code: "LOCKOUT",
    label: "Zaključan auto",
    allowedTiers: ["PRO_PARTNER"],
    baseFeeRsd: 2000,
    etaMinutes: { p2p: 999, pro: 25 },
  },
  TOW_OTHER: {
    code: "TOW_OTHER",
    label: "Šlep / veći kvar",
    allowedTiers: ["PRO_PARTNER"],
    baseFeeRsd: 3500,
    surchargeNote: "Osnovna naknada za izlazak + cena po km se dogovara pre utovara",
    etaMinutes: { p2p: 999, pro: 35 },
  },
  MECHANIC: {
    code: "MECHANIC",
    label: "Mobilni mehaničar",
    allowedTiers: ["PRO_PARTNER"],
    baseFeeRsd: 2500,
    surchargeNote: "Dijagnostika i popravka na terenu — složeniji radovi se doplaćuju",
    etaMinutes: { p2p: 999, pro: 40 },
  },
  ACCIDENT: {
    code: "ACCIDENT",
    label: "Saobraćajna nezgoda",
    allowedTiers: ["PRO_PARTNER"],
    baseFeeRsd: 2000,
    etaMinutes: { p2p: 999, pro: 20 },
  },
  ELECTRICAL: {
    code: "ELECTRICAL",
    label: "Električni kvar",
    allowedTiers: ["PRO_PARTNER"],
    baseFeeRsd: 2000,
    etaMinutes: { p2p: 999, pro: 35 },
  },
};

// ─── Zone modifiers ───────────────────────────────────────────────────────────

const ZONE_MULTIPLIER: Record<PriceZone, number> = {
  URBAN: 1.0,
  SUBURBAN: 1.15,
  HIGHWAY: 1.30,
  MOTORWAY: 1.50,
};

// ─── Time-of-day modifier ─────────────────────────────────────────────────────

/** Night surcharge: 22:00 – 06:00 */
function isNightTime(date: Date): boolean {
  const h = date.getHours();
  return h >= 22 || h < 6;
}

const NIGHT_MULTIPLIER = 1.25;

// ─── Legacy category → code mapping (backward compat with existing routes) ───

const LEGACY_MAP: Record<string, InterventionCode> = {
  "flat tire": "TIRE_ASSIST",
  battery: "JUMP_START",
  fuel: "FUEL_DELIVERY",
  lockout: "LOCKOUT",
  towing: "TOW_OTHER",
  mechanic: "MECHANIC",
  accident: "ACCIDENT",
  electrical: "ELECTRICAL",
  // Novi katalog (2026) → postojeće tarife
  battery_jump_cables: "JUMP_START",
  tire_spare_swap: "TIRE_ASSIST",
  tire_mobile_vulcanizer: "TIRE_ASSIST",
  fuel_deliver_site: "FUEL_DELIVERY",
  car_unlock_safe: "LOCKOUT",
  tow_city_intercity: "TOW_OTHER",
  field_belt_hose: "MECHANIC",
  obd2_diag_limp: "ELECTRICAL",
};

export function resolveInterventionCode(category: string): InterventionCode {
  const lower = category.toLowerCase();
  if (lower in LEGACY_MAP) return LEGACY_MAP[lower];
  const upper = category.toUpperCase() as InterventionCode;
  if (upper in INTERVENTION_RULES) return upper;
  throw new UnknownInterventionCodeError(category);
}

export class UnknownInterventionCodeError extends Error {
  constructor(category: string) {
    super(`Unsupported intervention category: ${category}`);
    this.name = "UnknownInterventionCodeError";
  }
}

export class ProviderTierNotAllowedError extends Error {
  constructor(code: InterventionCode, tier: ProviderTier) {
    super(`Provider tier ${tier} cannot accept ${code}`);
    this.name = "ProviderTierNotAllowedError";
  }
}

// ─── Main pricing function ────────────────────────────────────────────────────

export interface PriceBreakdown {
  code: InterventionCode;
  baseFeeRsd: number;
  zoneMultiplier: number;
  nightMultiplier: number;
  totalRsd: number;
  currency: "RSD";
  etaMinutes: number;
  surchargeNote?: string;
  isNight: boolean;
  zone: PriceZone;
}

export function calculatePrice(
  category: string,
  zone: PriceZone = "URBAN",
  tier: ProviderTier = "P2P_HELPER",
  at: Date = new Date()
): PriceBreakdown {
  const code = resolveInterventionCode(category);
  const rule = INTERVENTION_RULES[code];
  if (!rule.allowedTiers.includes(tier)) {
    throw new ProviderTierNotAllowedError(code, tier);
  }
  const zoneMult = ZONE_MULTIPLIER[zone];
  const night = isNightTime(at);
  const nightMult = night ? NIGHT_MULTIPLIER : 1.0;
  const total = Math.round(rule.baseFeeRsd * zoneMult * nightMult);
  const eta = tier === "PRO_PARTNER" ? rule.etaMinutes.pro : rule.etaMinutes.p2p;

  return {
    code,
    baseFeeRsd: rule.baseFeeRsd,
    zoneMultiplier: zoneMult,
    nightMultiplier: nightMult,
    totalRsd: total,
    currency: "RSD",
    etaMinutes: eta,
    surchargeNote: rule.surchargeNote,
    isNight: night,
    zone,
  };
}

// ─── Legacy shim (keeps existing imports working) ────────────────────────────

export interface Quote {
  amount: number;
  currency: "RSD";
  etaMinutes: number;
}

export function quoteForCategory(
  category: string,
  zone: PriceZone = "URBAN",
  at: Date = new Date()
): Quote {
  const p = calculatePrice(category, zone, "P2P_HELPER", at);
  return { amount: p.totalRsd, currency: "RSD", etaMinutes: p.etaMinutes };
}
