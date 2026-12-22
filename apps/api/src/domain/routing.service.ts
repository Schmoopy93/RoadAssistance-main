import { etaFromDistanceKm, haversineKm, roundKm } from "./geo.js";

export interface RouteEstimate {
  distanceKm: number;
  etaMinutes: number;
  source: "osrm" | "straight";
  geometry: Array<[number, number]>;
}

const cache = new Map<string, { value: RouteEstimate; expiresAt: number }>();
const CACHE_MS = 30_000;

function osrmBaseUrl() {
  return (process.env.OSRM_BASE_URL || "https://router.project-osrm.org").replace(/\/+$/, "");
}

function cacheKey(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  return [fromLat, fromLng, toLat, toLng].map((value) => value.toFixed(4)).join(",");
}

function straightLine(fromLat: number, fromLng: number, toLat: number, toLng: number, status?: string): RouteEstimate {
  const distanceKm = haversineKm(fromLat, fromLng, toLat, toLng);
  return {
    distanceKm: roundKm(distanceKm),
    etaMinutes: etaFromDistanceKm(distanceKm, status),
    source: "straight",
    geometry: [[fromLat, fromLng], [toLat, toLng]],
  };
}

export async function estimateRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  status?: string
): Promise<RouteEstimate> {
  const fallback = straightLine(fromLat, fromLng, toLat, toLng, status);
  if (status === "ON_SITE") return { ...fallback, etaMinutes: 0 };
  if (process.env.OSRM_ENABLED === "false" || process.env.NODE_ENV === "test") return fallback;

  const key = cacheKey(fromLat, fromLng, toLat, toLng);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.OSRM_TIMEOUT_MS || 2500));
  try {
    const url = `${osrmBaseUrl()}/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "Krecem/1.0" },
    });
    if (!response.ok) return fallback;
    const data = await response.json() as {
      code?: string;
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates: Array<[number, number]> };
      }>;
    };
    const route = data.routes?.[0];
    if (data.code !== "Ok" || !route) return fallback;
    const value: RouteEstimate = {
      distanceKm: roundKm(route.distance / 1000),
      etaMinutes: Math.max(1, Math.round(route.duration / 60)),
      source: "osrm",
      geometry: (route.geometry?.coordinates ?? []).map(([lng, lat]) => [lat, lng] as [number, number]),
    };
    if (value.geometry.length === 0) value.geometry = fallback.geometry;
    cache.set(key, { value, expiresAt: Date.now() + CACHE_MS });
    if (cache.size > 500) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    return value;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}
