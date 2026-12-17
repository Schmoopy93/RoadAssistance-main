/** Runtime pregled zahteva (bez Prisma migracije). */
const viewedByRequest = new Map<string, { providerId: string; viewedAt: string }>();

export function markRequestViewed(
  requestId: string,
  providerId: string
): { providerId: string; viewedAt: string; alreadyViewed: boolean } {
  const existing = viewedByRequest.get(requestId);
  if (existing) {
    return { ...existing, alreadyViewed: true };
  }
  const record = { providerId, viewedAt: new Date().toISOString() };
  viewedByRequest.set(requestId, record);
  return { ...record, alreadyViewed: false };
}

export function getRequestViewed(requestId: string): { providerId: string; viewedAt: string } | null {
  return viewedByRequest.get(requestId) ?? null;
}

export function clearRequestViewed(requestId: string): void {
  viewedByRequest.delete(requestId);
}
