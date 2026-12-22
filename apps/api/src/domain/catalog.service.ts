import { randomUUID } from "node:crypto";
import {
  SEED_JOB_TYPES,
  SEED_VERTICALS,
} from "./catalog-seed-data.js";

export type CatalogItemStatus = "ACTIVE" | "INACTIVE" | "PENDING";
export { URGENT_VERTICAL_CODES, SCHEDULED_VERTICAL_CODES } from "./catalog-seed-data.js";

export interface CatalogVertical {
  id: string;
  code: string;
  label: string;
  hint?: string;
  sortOrder: number;
  status: CatalogItemStatus;
}

export interface CatalogJobType {
  id: string;
  verticalId: string;
  verticalCode: string;
  code: string;
  label: string;
  hint?: string;
  legacyValue?: string;
  sortOrder: number;
  status: CatalogItemStatus;
}

export interface CatalogVerticalInput {
  code: string;
  label: string;
  hint?: string;
  sortOrder?: number;
  status?: CatalogItemStatus;
}

export interface CatalogJobTypeInput {
  verticalCode: string;
  code: string;
  label: string;
  hint?: string;
  legacyValue?: string;
  sortOrder?: number;
  status?: CatalogItemStatus;
}

class InMemoryCatalogRepository {
  private verticals = new Map<string, CatalogVertical>();
  private jobTypes = new Map<string, CatalogJobType>();

  constructor() {
    this.resetFromSeed();
  }

  replaceAll(verticals: CatalogVertical[], jobTypes: CatalogJobType[]): void {
    this.verticals.clear();
    this.jobTypes.clear();
    for (const item of verticals) this.verticals.set(item.id, item);
    for (const item of jobTypes) this.jobTypes.set(item.id, item);
  }

  resetFromSeed(): void {
    this.verticals.clear();
    this.jobTypes.clear();
    const verticalIds = new Map<string, string>();
    for (const item of SEED_VERTICALS) {
      const id = randomUUID();
      verticalIds.set(item.code, id);
      this.verticals.set(id, {
        id,
        code: item.code,
        label: item.label,
        hint: item.hint,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      });
    }
    for (const item of SEED_JOB_TYPES) {
      const verticalId = verticalIds.get(item.verticalCode);
      if (!verticalId) continue;
      const id = randomUUID();
      this.jobTypes.set(id, {
        id,
        verticalId,
        verticalCode: item.verticalCode,
        code: item.code,
        label: item.label,
        hint: item.hint,
        legacyValue: item.legacyValue,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      });
    }
  }

  listVerticals(includeInactive = false): CatalogVertical[] {
    return [...this.verticals.values()]
      .filter((item) => includeInactive || item.status === "ACTIVE")
      .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "sr"));
  }

  listJobTypes(verticalIdOrCode?: string, includeInactive = false): CatalogJobType[] {
    return [...this.jobTypes.values()]
      .filter((item) => {
        if (!includeInactive && item.status !== "ACTIVE") return false;
        if (!verticalIdOrCode) return true;
        return item.verticalId === verticalIdOrCode || item.verticalCode === verticalIdOrCode;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "sr"));
  }

  findJobTypeByCode(code: string): CatalogJobType | null {
    return [...this.jobTypes.values()].find((item) => item.code === code) ?? null;
  }

  findJobTypeByLegacyOrCode(value: string): CatalogJobType | null {
    const normalized = value.trim();
    return [...this.jobTypes.values()].find((item) =>
      item.code === normalized
      || item.code === normalized.toUpperCase()
      || item.legacyValue === normalized
    ) ?? null;
  }

  findVerticalByCode(code: string): CatalogVertical | null {
    return [...this.verticals.values()].find((item) => item.code === code) ?? null;
  }

  upsertVertical(input: CatalogVerticalInput): CatalogVertical {
    const existing = this.findVerticalByCode(input.code);
    if (existing) {
      const updated: CatalogVertical = {
        ...existing,
        label: input.label,
        hint: input.hint,
        sortOrder: input.sortOrder ?? existing.sortOrder,
        status: input.status ?? existing.status,
      };
      this.verticals.set(existing.id, updated);
      return updated;
    }
    const created: CatalogVertical = {
      id: randomUUID(),
      code: input.code,
      label: input.label,
      hint: input.hint,
      sortOrder: input.sortOrder ?? 0,
      status: input.status ?? "ACTIVE",
    };
    this.verticals.set(created.id, created);
    return created;
  }

  upsertJobType(input: CatalogJobTypeInput): CatalogJobType {
    const vertical = this.findVerticalByCode(input.verticalCode);
    if (!vertical) {
      throw new Error(`Unknown vertical code: ${input.verticalCode}`);
    }
    const existing = this.findJobTypeByCode(input.code);
    if (existing) {
      const updated: CatalogJobType = {
        ...existing,
        verticalId: vertical.id,
        verticalCode: vertical.code,
        label: input.label,
        hint: input.hint,
        legacyValue: input.legacyValue ?? existing.legacyValue,
        sortOrder: input.sortOrder ?? existing.sortOrder,
        status: input.status ?? existing.status,
      };
      this.jobTypes.set(existing.id, updated);
      return updated;
    }
    const created: CatalogJobType = {
      id: randomUUID(),
      verticalId: vertical.id,
      verticalCode: vertical.code,
      code: input.code,
      label: input.label,
      hint: input.hint,
      legacyValue: input.legacyValue,
      sortOrder: input.sortOrder ?? 0,
      status: input.status ?? "ACTIVE",
    };
    this.jobTypes.set(created.id, created);
    return created;
  }
}

const memoryCatalog = new InMemoryCatalogRepository();

export function getSeedVerticals(): CatalogVerticalInput[] {
  return SEED_VERTICALS;
}

export function getSeedJobTypes(): CatalogJobTypeInput[] {
  return SEED_JOB_TYPES;
}

export function listCatalogVerticals(includeInactive = false): CatalogVertical[] {
  return memoryCatalog.listVerticals(includeInactive);
}

export function listCatalogJobTypes(verticalIdOrCode?: string, includeInactive = false): CatalogJobType[] {
  return memoryCatalog.listJobTypes(verticalIdOrCode, includeInactive);
}

export function findCatalogJobType(codeOrLegacy: string): CatalogJobType | null {
  return memoryCatalog.findJobTypeByLegacyOrCode(codeOrLegacy);
}

export function findCatalogVertical(code: string): CatalogVertical | null {
  return memoryCatalog.findVerticalByCode(code);
}

export function upsertCatalogVertical(input: CatalogVerticalInput): CatalogVertical {
  return memoryCatalog.upsertVertical(input);
}

export function upsertCatalogJobType(input: CatalogJobTypeInput): CatalogJobType {
  return memoryCatalog.upsertJobType(input);
}

export function resolveJobTypeCodes(codes: string[]): string[] {
  const resolved: string[] = [];
  for (const code of codes) {
    const job = memoryCatalog.findJobTypeByLegacyOrCode(code);
    if (job && job.status === "ACTIVE") {
      resolved.push(job.code);
    }
  }
  return Array.from(new Set(resolved));
}

export function verticalCodesForJobCodes(jobCodes: string[]): string[] {
  const verticals = new Set<string>();
  for (const code of jobCodes) {
    const job = memoryCatalog.findJobTypeByCode(code);
    if (job) verticals.add(job.verticalCode);
  }
  return [...verticals];
}

export async function syncCatalogToPrisma(
  prisma: {
    serviceVertical: {
      upsert: (args: unknown) => Promise<{ id: string; code: string }>;
    };
    serviceJobType: {
      upsert: (args: unknown) => Promise<unknown>;
    };
  }
): Promise<void> {
  const verticalIdByCode = new Map<string, string>();
  for (const item of SEED_VERTICALS) {
    const row = await prisma.serviceVertical.upsert({
      where: { code: item.code },
      create: {
        code: item.code,
        label: item.label,
        hint: item.hint,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      },
      update: {
        label: item.label,
        hint: item.hint,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      },
    }) as { id: string; code: string };
    verticalIdByCode.set(row.code, row.id);
  }

  for (const item of SEED_JOB_TYPES) {
    const verticalId = verticalIdByCode.get(item.verticalCode);
    if (!verticalId) continue;
    await prisma.serviceJobType.upsert({
      where: { code: item.code },
      create: {
        verticalId,
        code: item.code,
        label: item.label,
        hint: item.hint,
        legacyValue: item.legacyValue,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      },
      update: {
        verticalId,
        label: item.label,
        hint: item.hint,
        legacyValue: item.legacyValue,
        sortOrder: item.sortOrder ?? 0,
        status: item.status ?? "ACTIVE",
      },
    });
  }

  await loadCatalogFromDatabase();
}

export function catalogUsesDatabase(): boolean {
  return process.env.USE_DATABASE === "true" && Boolean(process.env.DATABASE_URL);
}

export async function loadCatalogFromDatabase(): Promise<void> {
  if (!catalogUsesDatabase()) return;
  const { prisma } = await import("../infrastructure/database/client.js");
  const verticals = await prisma.serviceVertical.findMany();
  if (verticals.length === 0) return;
  const jobs = await prisma.serviceJobType.findMany({ include: { vertical: true } });
  memoryCatalog.replaceAll(
    verticals.map((item) => ({
      id: item.id,
      code: item.code,
      label: item.label,
      hint: item.hint ?? undefined,
      sortOrder: item.sortOrder,
      status: item.status as CatalogItemStatus,
    })),
    jobs.map((item) => ({
      id: item.id,
      verticalId: item.verticalId,
      verticalCode: item.vertical.code,
      code: item.code,
      label: item.label,
      hint: item.hint ?? undefined,
      legacyValue: item.legacyValue ?? undefined,
      sortOrder: item.sortOrder,
      status: item.status as CatalogItemStatus,
    }))
  );
}

export async function persistCatalogVertical(item: CatalogVertical): Promise<void> {
  if (!catalogUsesDatabase()) return;
  const { prisma } = await import("../infrastructure/database/client.js");
  await prisma.serviceVertical.upsert({
    where: { code: item.code },
    create: {
      id: item.id,
      code: item.code,
      label: item.label,
      hint: item.hint,
      sortOrder: item.sortOrder,
      status: item.status,
    },
    update: {
      label: item.label,
      hint: item.hint,
      sortOrder: item.sortOrder,
      status: item.status,
    },
  });
}

export async function persistCatalogJobType(item: CatalogJobType): Promise<void> {
  if (!catalogUsesDatabase()) return;
  const { prisma } = await import("../infrastructure/database/client.js");
  const vertical = await prisma.serviceVertical.findUnique({ where: { code: item.verticalCode } });
  if (!vertical) throw new Error(`Unknown vertical code: ${item.verticalCode}`);
  await prisma.serviceJobType.upsert({
    where: { code: item.code },
    create: {
      id: item.id,
      verticalId: vertical.id,
      code: item.code,
      label: item.label,
      hint: item.hint,
      legacyValue: item.legacyValue,
      sortOrder: item.sortOrder,
      status: item.status,
    },
    update: {
      verticalId: vertical.id,
      label: item.label,
      hint: item.hint,
      legacyValue: item.legacyValue,
      sortOrder: item.sortOrder,
      status: item.status,
    },
  });
}

/** Briše stari katalog (uz provider linkove) i upisuje seed. */
export async function replaceCatalogInPrisma(prisma: {
  providerSkill: { deleteMany: (args?: unknown) => Promise<unknown> };
  providerVertical: { deleteMany: (args?: unknown) => Promise<unknown> };
  providerService: { updateMany: (args: unknown) => Promise<unknown> };
  serviceJobType: {
    deleteMany: (args?: unknown) => Promise<unknown>;
    upsert: (args: unknown) => Promise<unknown>;
  };
  serviceVertical: {
    deleteMany: (args?: unknown) => Promise<unknown>;
    upsert: (args: unknown) => Promise<{ id: string; code: string }>;
  };
  providerProfile: {
    updateMany: (args: unknown) => Promise<unknown>;
  };
}): Promise<void> {
  await prisma.providerSkill.deleteMany({});
  await prisma.providerVertical.deleteMany({});
  await prisma.providerService.updateMany({
    data: { jobTypeId: null },
  });
  await prisma.providerProfile.updateMany({
    data: { skills: [] },
  });
  await prisma.serviceJobType.deleteMany({});
  await prisma.serviceVertical.deleteMany({});
  await syncCatalogToPrisma(prisma);
}
