import { timingSafeEqual } from "node:crypto";
import type { Request } from "express";

function normalizeAdminKey(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function keysEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function isAdminRequest(req: Request): boolean {
  const configured = normalizeAdminKey(process.env.CATALOG_ADMIN_KEY);
  if (!configured) {
    return process.env.NODE_ENV !== "production";
  }
  const provided = normalizeAdminKey(req.header("x-catalog-admin-key") ?? undefined);
  if (!provided) return false;
  return keysEqual(provided, configured);
}

export function assertAdmin(req: Request): void {
  if (!isAdminRequest(req)) {
    const error = new Error("Admin authorization required");
    error.name = "AdminUnauthorizedError";
    throw error;
  }
}
