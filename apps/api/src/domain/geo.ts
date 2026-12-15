export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function etaFromDistanceKm(distanceKm: number, status?: string): number {
  if (status === "ON_SITE") return 0;
  if (!Number.isFinite(distanceKm) || distanceKm <= 0.05) return 1;
  return Math.max(1, Math.round((distanceKm / 28) * 60));
}

export function roundKm(value: number): number {
  return Math.round(value * 10) / 10;
}
