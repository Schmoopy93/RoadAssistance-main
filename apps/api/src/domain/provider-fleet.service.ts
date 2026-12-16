import {
  INTERVENTION_RULES,
  resolveInterventionCode,
  UnknownInterventionCodeError,
  type InterventionCode,
  type ProviderTier,
} from "@krecem/shared";
import {
  findCatalogJobType,
  findCatalogVertical,
  verticalCodesForJobCodes,
} from "./catalog.service.js";

export type ProviderWorkStatus =
  | "OFFLINE"
  | "ONLINE_AVAILABLE"
  | "EN_ROUTE"
  | "ON_SITE";

export type ProviderVerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";

export type ProviderTypeCode = "ROADSIDE_HELPER" | "PROFESSIONAL";

export interface FleetProviderSnapshot {
  id: string;
  type: ProviderTypeCode | string;
  verificationStatus: ProviderVerificationStatus;
  workStatus: ProviderWorkStatus;
  acceptedCategories: string[];
}

export class ProviderNotVerifiedError extends Error {
  constructor(providerId: string) {
    super(`Provider ${providerId} is not verified for fieldwork`);
    this.name = "ProviderNotVerifiedError";
  }
}

export class InvalidProviderStatusTransitionError extends Error {
  constructor(from: ProviderWorkStatus, to: ProviderWorkStatus) {
    super(`Invalid provider status transition: ${from} -> ${to}`);
    this.name = "InvalidProviderStatusTransitionError";
  }
}

export class ProviderCategoryNotAllowedError extends Error {
  constructor(providerId: string, category: string) {
    super(`Provider ${providerId} cannot accept category ${category}`);
    this.name = "ProviderCategoryNotAllowedError";
  }
}

export class ProviderNotAvailableError extends Error {
  constructor(providerId: string, status: ProviderWorkStatus) {
    super(`Provider ${providerId} is not available (status=${status})`);
    this.name = "ProviderNotAvailableError";
  }
}

const MANUAL_TRANSITIONS: Record<ProviderWorkStatus, ProviderWorkStatus[]> = {
  OFFLINE: ["ONLINE_AVAILABLE"],
  ONLINE_AVAILABLE: ["OFFLINE"],
  EN_ROUTE: [],
  ON_SITE: [],
};

const JOB_TRANSITIONS: Record<ProviderWorkStatus, ProviderWorkStatus[]> = {
  OFFLINE: [],
  ONLINE_AVAILABLE: ["EN_ROUTE"],
  EN_ROUTE: ["ON_SITE", "ONLINE_AVAILABLE", "OFFLINE"],
  ON_SITE: ["ONLINE_AVAILABLE", "OFFLINE"],
};

export function toProviderTier(type: string): ProviderTier {
  return type === "PROFESSIONAL" || type === "PRO_PARTNER"
    ? "PRO_PARTNER"
    : "P2P_HELPER";
}

export function defaultCategoriesForType(type: string): string[] {
  const tier = toProviderTier(type);
  return (Object.keys(INTERVENTION_RULES) as InterventionCode[]).filter(
    (code) => INTERVENTION_RULES[code].allowedTiers.includes(tier)
  );
}

export function resolveJobTypeCode(category: string): string {
  const catalogJob = findCatalogJobType(category);
  if (catalogJob) return catalogJob.code;
  return resolveInterventionCode(category);
}

const P2P_ROADSIDE_VERTICALS = new Set([
  "ROADSIDE",
  "ROAD_BATTERY",
  "ROAD_TIRES",
  "ROAD_FLUIDS",
  "AUTO_LOCKSMITH",
  "FIELD_AUTO_TECH",
  "TOW_RECOVERY",
  "AUTO_LOGISTICS",
  "AUTO_CARE_FIELD",
]);

export function inferProviderTypeFromJobs(jobCodes: string[]): ProviderTypeCode {
  const verticals = verticalCodesForJobCodes(jobCodes);
  if (verticals.some((code) => !P2P_ROADSIDE_VERTICALS.has(code))) {
    return "PROFESSIONAL";
  }
  for (const code of jobCodes) {
    try {
      const intervention = resolveInterventionCode(code);
      if (!INTERVENTION_RULES[intervention].allowedTiers.includes("P2P_HELPER")) {
        return "PROFESSIONAL";
      }
    } catch {
      // Non-legacy catalog codes without tier rules stay P2P when vertical is roadside-like.
    }
  }
  return "ROADSIDE_HELPER";
}

export function isDispatchable(provider: FleetProviderSnapshot): boolean {
  return (
    provider.verificationStatus === "VERIFIED" &&
    provider.workStatus === "ONLINE_AVAILABLE"
  );
}

export function canAcceptCategory(
  provider: FleetProviderSnapshot,
  category: string
): boolean {
  const catalogJob = findCatalogJobType(category);
  if (catalogJob) {
    try {
      const intervention = resolveInterventionCode(catalogJob.code);
      const tier = toProviderTier(provider.type);
      if (!INTERVENTION_RULES[intervention].allowedTiers.includes(tier)) {
        return false;
      }
    } catch (error) {
      if (!(error instanceof UnknownInterventionCodeError)) throw error;
    }
    return provider.acceptedCategories.includes(catalogJob.code);
  }

  const code = resolveInterventionCode(category);
  const tier = toProviderTier(provider.type);
  if (!INTERVENTION_RULES[code].allowedTiers.includes(tier)) {
    return false;
  }
  return provider.acceptedCategories.includes(code);
}

export function assertCanAcceptRequest(
  provider: FleetProviderSnapshot,
  category: string
): void {
  if (provider.verificationStatus !== "VERIFIED") {
    throw new ProviderNotVerifiedError(provider.id);
  }
  if (provider.workStatus !== "ONLINE_AVAILABLE") {
    throw new ProviderNotAvailableError(provider.id, provider.workStatus);
  }
  if (!canAcceptCategory(provider, category)) {
    throw new ProviderCategoryNotAllowedError(provider.id, category);
  }
}

export function transitionWorkStatus(
  current: ProviderWorkStatus,
  next: ProviderWorkStatus,
  mode: "manual" | "job"
): ProviderWorkStatus {
  const allowed =
    mode === "manual" ? MANUAL_TRANSITIONS[current] : JOB_TRANSITIONS[current];
  if (!allowed.includes(next)) {
    throw new InvalidProviderStatusTransitionError(current, next);
  }
  return next;
}

export function workStatusToAvailable(status: ProviderWorkStatus): boolean {
  return status === "ONLINE_AVAILABLE";
}

export function normalizeAcceptedCategories(
  type: string,
  categories: string[]
): string[] {
  const tier = toProviderTier(type);
  const unique = new Set<string>();
  for (const raw of categories) {
    const catalogJob = findCatalogJobType(raw);
    if (catalogJob) {
      if (catalogJob.status !== "ACTIVE") {
        throw new ProviderCategoryNotAllowedError("self", catalogJob.code);
      }
      try {
        const intervention = resolveInterventionCode(catalogJob.code);
        if (!INTERVENTION_RULES[intervention].allowedTiers.includes(tier)) {
          throw new ProviderCategoryNotAllowedError("self", catalogJob.code);
        }
      } catch (error) {
        if (error instanceof ProviderCategoryNotAllowedError) throw error;
        if (!(error instanceof UnknownInterventionCodeError)) throw error;
      }
      unique.add(catalogJob.code);
      continue;
    }

    const code = resolveInterventionCode(raw);
    if (!INTERVENTION_RULES[code].allowedTiers.includes(tier)) {
      throw new ProviderCategoryNotAllowedError("self", code);
    }
    unique.add(code);
  }
  return [...unique];
}

export function normalizeVerticalCodes(
  verticalCodes: string[] | undefined,
  jobCodes: string[]
): string[] {
  const fromJobs = verticalCodesForJobCodes(jobCodes);
  const explicit = (verticalCodes ?? [])
    .map((code) => findCatalogVertical(code)?.code)
    .filter((code): code is string => Boolean(code));
  return Array.from(new Set([...explicit, ...fromJobs]));
}
