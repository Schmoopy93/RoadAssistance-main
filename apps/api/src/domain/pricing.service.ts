import {
  calculatePrice,
  resolveInterventionCode,
  INTERVENTION_RULES,
  type PriceBreakdown,
  type PriceZone,
  type ProviderTier,
  type InterventionCode,
} from "@pomoc-na-putu/shared";

export type { PriceBreakdown, PriceZone, ProviderTier, InterventionCode };

/**
 * Derive zone from coordinates.
 * In production this would call a geo-boundary service or PostGIS query.
 * For now: simple bounding-box heuristic for Serbia.
 */
export function detectZone(latitude: number, longitude: number): PriceZone {
  // Major city centres (Belgrade, Novi Sad, Niš, Kragujevac) → URBAN
  const URBAN_CENTRES = [
    { lat: 44.8176, lng: 20.4633, radiusDeg: 0.12 }, // Belgrade
    { lat: 45.2671, lng: 19.8335, radiusDeg: 0.10 }, // Novi Sad
    { lat: 43.3209, lng: 21.8954, radiusDeg: 0.09 }, // Niš
    { lat: 44.0165, lng: 20.9114, radiusDeg: 0.08 }, // Kragujevac
  ];

  for (const c of URBAN_CENTRES) {
    const d = Math.sqrt((latitude - c.lat) ** 2 + (longitude - c.lng) ** 2);
    if (d <= c.radiusDeg) return "URBAN";
  }

  // Serbia bounding box: lat 42.2–46.2, lng 18.8–23.0
  const inSerbia =
    latitude >= 42.2 && latitude <= 46.2 &&
    longitude >= 18.8 && longitude <= 23.0;

  if (!inSerbia) return "MOTORWAY"; // outside known bounds → highest tariff

  // Rough suburban ring (within ~30 km of any urban centre)
  for (const c of URBAN_CENTRES) {
    const d = Math.sqrt((latitude - c.lat) ** 2 + (longitude - c.lng) ** 2);
    if (d <= 0.35) return "SUBURBAN";
  }

  // Everything else in Serbia → HIGHWAY
  return "HIGHWAY";
}

export interface PriceQuote {
  breakdown: PriceBreakdown;
  /** Human-readable summary for the customer */
  summary: string;
}

export function getPriceQuote(
  category: string,
  latitude: number,
  longitude: number,
  tier?: ProviderTier,
  at: Date = new Date()
): PriceQuote {
  const zone = detectZone(latitude, longitude);
  const allowedTiers = getAllowedTiers(category);
  const selectedTier = tier ?? (
    allowedTiers.includes("P2P_HELPER") ? "P2P_HELPER" : "PRO_PARTNER"
  );
  const breakdown = calculatePrice(category, zone, selectedTier, at);

  const parts: string[] = [`Osnovna naknada: ${breakdown.baseFeeRsd} RSD`];
  if (breakdown.zoneMultiplier > 1)
    parts.push(`Zona (${breakdown.zone}): ×${breakdown.zoneMultiplier}`);
  if (breakdown.isNight)
    parts.push(`Noćna tarifa: ×${breakdown.nightMultiplier}`);

  const summary = parts.join(" | ") + ` → Ukupno: ${breakdown.totalRsd} RSD`;

  return { breakdown, summary };
}

export function getAllowedTiers(category: string): ProviderTier[] {
  const code = resolveInterventionCode(category);
  return INTERVENTION_RULES[code].allowedTiers;
}

export { calculatePrice, resolveInterventionCode, INTERVENTION_RULES };
