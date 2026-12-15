import type { CreateRequestInput, Coordinates } from "@pomoc-na-putu/shared";

export function resolveMobileApiUrl(configuredUrl?: string, hostUri?: string | null): string {
  const configured = configuredUrl?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  if (hostUri) {
    const url = new URL(hostUri.includes("://") ? hostUri : `http://${hostUri}`);
    return `http://${url.hostname}:4000`;
  }

  return "http://localhost:4000";
}

export function createRequestPayload(category: string, location: Coordinates): CreateRequestInput {
  return {
    category,
    location: {
      latitude: location.latitude,
      longitude: location.longitude,
      ...(location.accuracy === undefined ? {} : { accuracy: location.accuracy })
    }
  };
}
