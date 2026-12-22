import type { Request, Response } from "express";
import {
  UnauthorizedSessionError,
  resolveSession,
  type AuthUser,
} from "../domain/auth.service.js";
import {
  ProviderSessionError,
  resolveProviderSession,
} from "../domain/provider-auth.service.js";
import type { StoredProvider } from "../infrastructure/store.js";

const CUSTOMER_COOKIE = "customer_session";
const PROVIDER_COOKIE = "provider_session";

export function readCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  const part = cookieHeader
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix));
  if (!part) return null;
  return decodeURIComponent(part.slice(prefix.length));
}

export function readBearerToken(req: Request): string | null {
  const header = req.header("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}

export function setCustomerSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(CUSTOMER_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearCustomerSessionCookie(res: Response): void {
  res.clearCookie(CUSTOMER_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export function setProviderSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(PROVIDER_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearProviderSessionCookie(res: Response): void {
  res.clearCookie(PROVIDER_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export async function requireProvider(req: Request): Promise<StoredProvider> {
  try {
    const bearer = req.header("x-provider-token") || undefined;
    return await resolveProviderSession(req.header("cookie"), bearer);
  } catch (error) {
    if (error instanceof ProviderSessionError) throw error;
    throw error;
  }
}

export async function requireCustomer(req: Request): Promise<AuthUser> {
  const token =
    readCookie(req.header("cookie"), CUSTOMER_COOKIE) ??
    readBearerToken(req);
  if (!token) throw new UnauthorizedSessionError();
  return resolveSession(token);
}

export function allowDemoCustomer(): boolean {
  if (process.env.NODE_ENV === "test") return true;
  if (process.env.NODE_ENV === "production") return false;
  return process.env.ALLOW_DEMO_CUSTOMER === "true";
}
