import type { Request } from "express";

export function isAdminRequest(req: Request): boolean {
  const configured = process.env.CATALOG_ADMIN_KEY?.trim();
  if (!configured) {
    return process.env.NODE_ENV !== "production";
  }
  return req.header("x-catalog-admin-key") === configured;
}

export function assertAdmin(req: Request): void {
  if (!isAdminRequest(req)) {
    const error = new Error("Admin authorization required");
    error.name = "AdminUnauthorizedError";
    throw error;
  }
}
