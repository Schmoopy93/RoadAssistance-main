import type { Request } from "express";
import { UnauthorizedSessionError } from "../domain/auth.service.js";
import { canAcceptCategory } from "../domain/provider-fleet.service.js";
import { haversineKm } from "../domain/geo.js";
import type { StoredProvider, StoredRequest } from "../infrastructure/store.js";
import { getStore } from "../infrastructure/store.js";
import { isAdminRequest } from "./admin-auth.js";
import { allowDemoCustomer, requireCustomer, requireProvider } from "./session-auth.js";
import { getMonthlyRequestAllowance } from "../domain/subscription-plan.service.js";

const DEMO_CUSTOMER_ID =
  process.env.DEMO_CUSTOMER_ID ||
  "00000000-0000-4000-8000-000000000001";

export type RequestAccess =
  | { allowed: true; role: "admin" | "customer" | "provider" | "demo" }
  | { allowed: false; status: 401 | 403 };

type AccessInput = {
  cookie?: string;
  authorization?: string;
  providerToken?: string;
  admin: boolean;
};

function requestFromHeaders(input: AccessInput): Request {
  return {
    header(name: string) {
      const key = name.toLowerCase();
      if (key === "cookie") return input.cookie;
      if (key === "authorization") return input.authorization;
      if (key === "x-provider-token") return input.providerToken;
      return undefined;
    },
  } as Request;
}

async function readCustomer(input: AccessInput) {
  try {
    return await requireCustomer(requestFromHeaders(input));
  } catch (error) {
    if (error instanceof UnauthorizedSessionError) return null;
    throw error;
  }
}

async function readProvider(input: AccessInput): Promise<StoredProvider | null> {
  try {
    return await requireProvider(requestFromHeaders(input));
  } catch {
    return null;
  }
}

function providerCanSeeMatching(provider: StoredProvider, record: StoredRequest): boolean {
  if (record.status !== "MATCHING") return false;
  if (provider.verificationStatus !== "VERIFIED") return false;
  if (record.providerId && record.providerId !== provider.id) return false;
  if (!canAcceptCategory(provider, record.category)) return false;
  const distance = haversineKm(
    provider.latitude,
    provider.longitude,
    Number(record.latitude),
    Number(record.longitude)
  );
  return distance <= provider.serviceRadiusKm;
}

export async function authorizeRequestAccess(
  input: AccessInput,
  record: StoredRequest,
  options: { allowMatchingProvider?: boolean } = {}
): Promise<RequestAccess> {
  if (input.admin) return { allowed: true, role: "admin" };

  const customer = await readCustomer(input);
  if (customer && customer.id === record.customerId) {
    return { allowed: true, role: "customer" };
  }

  const provider = await readProvider(input);
  if (provider) {
    if (record.providerId === provider.id) {
      return { allowed: true, role: "provider" };
    }
    const store = await getStore();
    const offer = await store.findPendingOffer(record.id, provider.id);
    if (record.status === "MATCHING" && (offer || (options.allowMatchingProvider && providerCanSeeMatching(provider, record)))) {
      const allowance = await getMonthlyRequestAllowance(provider.id);
      if (allowance.reached) return { allowed: false, status: 403 };
    }
    if (offer) return { allowed: true, role: "provider" };
    if (options.allowMatchingProvider && providerCanSeeMatching(provider, record)) {
      return { allowed: true, role: "provider" };
    }
  }

  if (!customer && !provider && allowDemoCustomer() && record.customerId === DEMO_CUSTOMER_ID) {
    return { allowed: true, role: "demo" };
  }

  if (!customer && !provider) return { allowed: false, status: 401 };
  return { allowed: false, status: 403 };
}

export function accessInputFromRequest(req: Request): AccessInput {
  return {
    cookie: req.header("cookie"),
    authorization: req.header("authorization"),
    providerToken: req.header("x-provider-token"),
    admin:
      Boolean(process.env.CATALOG_ADMIN_KEY?.trim()) &&
      Boolean(req.header("x-catalog-admin-key")) &&
      isAdminRequest(req),
  };
}

export async function listVisibleMatchingRequests(req: Request): Promise<
  | { ok: true; requests: StoredRequest[] }
  | { ok: false; status: 401 | 403 }
> {
  if (
    Boolean(process.env.CATALOG_ADMIN_KEY?.trim()) &&
    Boolean(req.header("x-catalog-admin-key")) &&
    isAdminRequest(req)
  ) {
    const store = await getStore();
    return { ok: true, requests: await store.listMatchingRequests() };
  }

  let provider: StoredProvider;
  try {
    provider = await requireProvider(req);
  } catch {
    return { ok: false, status: 401 };
  }
  if (provider.verificationStatus !== "VERIFIED") {
    return { ok: false, status: 403 };
  }

  const allowance = await getMonthlyRequestAllowance(provider.id);
  if (allowance.reached) {
    return { ok: true, requests: [] };
  }

  const store = await getStore();
  const requests = await store.listMatchingRequests();
  const visible: StoredRequest[] = [];
  for (const record of requests) {
    const offer = await store.findPendingOffer(record.id, provider.id);
    if (offer || providerCanSeeMatching(provider, record)) {
      visible.push(record);
    }
  }
  return { ok: true, requests: visible };
}
