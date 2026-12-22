import { randomUUID } from "node:crypto";
import {
  catalogUsesDatabase,
  findCatalogJobType,
  findCatalogVertical,
  listCatalogJobTypes,
  listCatalogVerticals,
  loadCatalogFromDatabase,
  persistCatalogJobType,
  persistCatalogVertical,
  upsertCatalogJobType,
  upsertCatalogVertical,
  type CatalogItemStatus,
} from "./catalog.service.js";
import { getStore } from "../infrastructure/store.js";

export type ProposalKind = "vertical" | "jobType";
export type ProposalDecision = "PENDING" | "APPROVED" | "REJECTED";

export interface CatalogProposal {
  id: string;
  kind: ProposalKind;
  code: string;
  label: string;
  hint?: string;
  verticalCode?: string;
  status: ProposalDecision;
  itemStatus: CatalogItemStatus;
  providerId: string;
  providerName: string;
  rejectionReason?: string;
  serviceId?: string;
  createdAt: string;
}

type ProposalMeta = {
  providerId: string;
  providerName: string;
  providerUserId?: string;
  kind: ProposalKind;
  code: string;
  label: string;
  verticalCode?: string;
  serviceId?: string;
  rejectionReason?: string;
  decision: ProposalDecision;
};

const memoryEvents: Array<{ subjectId: string; action: string; metadata: ProposalMeta; createdAt: Date }> = [];

function normalizeLabel(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase("sr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "dj")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function codeFromLabel(label: string): string {
  const base = normalizeLabel(label).toUpperCase().replace(/\s+/g, "_").slice(0, 32) || "STAVKA";
  return `P_${base}`.slice(0, 40);
}

function uniqueCode(label: string): string {
  const base = codeFromLabel(label);
  let code = base;
  let suffix = 2;
  while (findCatalogVertical(code) || findCatalogJobType(code)) {
    const tail = `_${suffix}`;
    code = `${base.slice(0, 40 - tail.length)}${tail}`;
    suffix += 1;
  }
  return code;
}

async function recordEvent(subjectType: string, subjectId: string, action: string, metadata: ProposalMeta) {
  if (catalogUsesDatabase()) {
    const { prisma } = await import("../infrastructure/database/client.js");
    await prisma.auditEvent.create({
      data: {
        actorId: metadata.providerUserId && /^[0-9a-f-]{36}$/i.test(metadata.providerUserId) ? metadata.providerUserId : null,
        action,
        subjectType,
        subjectId,
        metadata: metadata as object,
      },
    });
    return;
  }
  memoryEvents.push({ subjectId, action, metadata, createdAt: new Date() });
}

async function listEvents(): Promise<Array<{ subjectId: string; action: string; metadata: ProposalMeta; createdAt: Date; subjectType: string }>> {
  if (catalogUsesDatabase()) {
    const { prisma } = await import("../infrastructure/database/client.js");
    const rows = await prisma.auditEvent.findMany({
      where: { action: { startsWith: "catalog.proposal." } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => ({
      subjectId: row.subjectId,
      subjectType: row.subjectType,
      action: row.action,
      metadata: row.metadata as ProposalMeta,
      createdAt: row.createdAt,
    }));
  }
  return memoryEvents.map((event) => ({ ...event, subjectType: event.metadata.kind === "vertical" ? "service_vertical" : "service_job_type" }));
}

function subjectType(kind: ProposalKind) {
  return kind === "vertical" ? "service_vertical" : "service_job_type";
}

export async function listCatalogProposals(providerId?: string): Promise<CatalogProposal[]> {
  const events = await listEvents();
  const latest = new Map<string, (typeof events)[number]>();
  const created = new Map<string, Date>();
  for (const event of events) {
    if (!event.metadata?.providerId) continue;
    if (!created.has(event.subjectId)) created.set(event.subjectId, event.createdAt);
    latest.set(event.subjectId, event);
  }

  const result: CatalogProposal[] = [];
  for (const [subjectId, event] of latest) {
    const meta = event.metadata;
    if (providerId && meta.providerId !== providerId) continue;
    const item = meta.kind === "vertical" ? findCatalogVertical(meta.code) : findCatalogJobType(meta.code);
    if (!item) continue;
    result.push({
      id: subjectId,
      kind: meta.kind,
      code: meta.code,
      label: item.label,
      hint: item.hint,
      verticalCode: meta.verticalCode,
      status: meta.decision,
      itemStatus: item.status,
      providerId: meta.providerId,
      providerName: meta.providerName,
      rejectionReason: meta.rejectionReason,
      serviceId: meta.serviceId,
      createdAt: (created.get(subjectId) ?? event.createdAt).toISOString(),
    });
  }
  return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function findSimilarCatalogLabel(kind: ProposalKind, label: string, verticalCode?: string) {
  const target = normalizeLabel(label);
  if (kind === "vertical") {
    return listCatalogVerticals(true).find((item) => normalizeLabel(item.label) === target) ?? null;
  }
  return listCatalogJobTypes(verticalCode, true).find((item) => normalizeLabel(item.label) === target) ?? null;
}

export async function createCatalogProposal(input: {
  kind: ProposalKind;
  label: string;
  hint?: string;
  verticalCode?: string;
  provider: { id: string; name: string; userId: string };
  service?: {
    description?: string;
    priceRsd: number;
    priceToRsd?: number;
    pricingModel?: "FIXED" | "FROM" | "RANGE";
    includesNote?: string;
    excludesNote?: string;
  };
}): Promise<CatalogProposal> {
  const label = input.label.trim();
  const similar = findSimilarCatalogLabel(input.kind, label, input.kind === "jobType" ? input.verticalCode : undefined);
  if (similar) {
    throw new ProposalError(`Već postoji stavka „${similar.label}“ sa statusom ${similar.status}.`);
  }

  const code = uniqueCode(label);
  let itemId: string;
  let verticalCode = input.verticalCode;

  if (input.kind === "vertical") {
    const created = upsertCatalogVertical({
      code,
      label,
      hint: input.hint,
      sortOrder: 9000,
      status: "PENDING",
    });
    await persistCatalogVertical(created);
    verticalCode = created.code;
  } else {
    if (!input.verticalCode || !findCatalogVertical(input.verticalCode)) {
      throw new ProposalError("Izaberite delatnost kojoj pripada novi posao.");
    }
    const created = upsertCatalogJobType({
      verticalCode: input.verticalCode,
      code,
      label,
      hint: input.hint,
      sortOrder: 9000,
      status: "PENDING",
    });
    await persistCatalogJobType(created);
  }

  await loadCatalogFromDatabase();
  const stored = input.kind === "vertical" ? findCatalogVertical(code) : findCatalogJobType(code);
  if (!stored) throw new ProposalError("Predlog nije sačuvan.");
  itemId = stored.id;

  let serviceId: string | undefined;
  if (input.service && input.kind === "jobType") {
    const store = await getStore();
    const service = await store.createProviderService({
      providerId: input.provider.id,
      jobTypeId: itemId,
      jobTypeCode: code,
      name: label,
      description: input.service.description,
      priceRsd: input.service.priceRsd,
      priceToRsd: input.service.priceToRsd,
      pricingModel: input.service.pricingModel ?? "FIXED",
      includesNote: input.service.includesNote,
      excludesNote: input.service.excludesNote,
      active: false,
    });
    serviceId = service.id;
  }

  const metadata: ProposalMeta = {
    providerId: input.provider.id,
    providerName: input.provider.name,
    providerUserId: input.provider.userId,
    kind: input.kind,
    code,
    label,
    verticalCode,
    serviceId,
    decision: "PENDING",
  };
  await recordEvent(subjectType(input.kind), itemId, "catalog.proposal.created", metadata);

  return {
    id: itemId,
    kind: input.kind,
    code,
    label,
    hint: input.hint,
    verticalCode,
    status: "PENDING",
    itemStatus: "PENDING",
    providerId: input.provider.id,
    providerName: input.provider.name,
    serviceId,
    createdAt: new Date().toISOString(),
  };
}

export async function decideCatalogProposal(
  id: string,
  decision: "APPROVED" | "REJECTED",
  rejectionReason?: string
): Promise<CatalogProposal> {
  const proposals = await listCatalogProposals();
  const proposal = proposals.find((item) => item.id === id);
  if (!proposal) throw new ProposalError("Predlog nije pronađen.", 404);
  if (proposal.status !== "PENDING") throw new ProposalError("Predlog je već obrađen.", 409);
  if (decision === "REJECTED" && !rejectionReason?.trim()) {
    throw new ProposalError("Unesite razlog odbijanja.");
  }

  const nextStatus: CatalogItemStatus = decision === "APPROVED" ? "ACTIVE" : "INACTIVE";

  if (proposal.kind === "vertical") {
    const current = findCatalogVertical(proposal.code);
    if (!current) throw new ProposalError("Predlog nije pronađen.", 404);
    const updated = upsertCatalogVertical({
      code: current.code,
      label: current.label,
      hint: current.hint,
      sortOrder: current.sortOrder,
      status: nextStatus,
    });
    await persistCatalogVertical(updated);
    if (decision === "APPROVED") {
      const jobs = listCatalogJobTypes(current.code, true).filter(
        (job) => job.status === "PENDING" && proposals.some((item) => item.code === job.code && item.providerId === proposal.providerId && item.status === "PENDING")
      );
      for (const job of jobs) {
        const updatedJob = upsertCatalogJobType({
          verticalCode: job.verticalCode,
          code: job.code,
          label: job.label,
          hint: job.hint,
          legacyValue: job.legacyValue,
          sortOrder: job.sortOrder,
          status: "ACTIVE",
        });
        await persistCatalogJobType(updatedJob);
      }
    }
  } else {
    const current = findCatalogJobType(proposal.code);
    if (!current) throw new ProposalError("Predlog nije pronađen.", 404);
    if (decision === "APPROVED") {
      const vertical = findCatalogVertical(current.verticalCode);
      if (vertical && vertical.status !== "ACTIVE") {
        throw new ProposalError("Prvo odobrite delatnost kojoj ovaj posao pripada.", 409);
      }
    }
    const updated = upsertCatalogJobType({
      verticalCode: current.verticalCode,
      code: current.code,
      label: current.label,
      hint: current.hint,
      legacyValue: current.legacyValue,
      sortOrder: current.sortOrder,
      status: nextStatus,
    });
    await persistCatalogJobType(updated);
  }

  await loadCatalogFromDatabase();

  const store = await getStore();
  if (decision === "APPROVED") {
    const provider = await store.findProviderById(proposal.providerId);
    if (provider && proposal.kind === "jobType" && !provider.acceptedCategories.includes(proposal.code)) {
      await store.updateProvider(provider.id, {
        acceptedCategories: [...provider.acceptedCategories, proposal.code],
      });
    }
    if (proposal.serviceId) {
      await store.updateProviderService(proposal.providerId, proposal.serviceId, { active: true });
    }
    if (proposal.kind === "vertical") {
      for (const child of proposals.filter((item) => item.kind === "jobType" && item.verticalCode === proposal.code && item.providerId === proposal.providerId && item.status === "PENDING")) {
        if (child.serviceId) await store.updateProviderService(child.providerId, child.serviceId, { active: true });
        const owner = await store.findProviderById(child.providerId);
        if (owner && !owner.acceptedCategories.includes(child.code)) {
          await store.updateProvider(owner.id, { acceptedCategories: [...owner.acceptedCategories, child.code] });
        }
        await recordEvent("service_job_type", child.id, "catalog.proposal.approved", {
          providerId: child.providerId,
          providerName: child.providerName,
          kind: child.kind,
          code: child.code,
          label: child.label,
          verticalCode: child.verticalCode,
          serviceId: child.serviceId,
          decision: "APPROVED",
        });
      }
    }
  }

  await recordEvent(subjectType(proposal.kind), proposal.id, decision === "APPROVED" ? "catalog.proposal.approved" : "catalog.proposal.rejected", {
    providerId: proposal.providerId,
    providerName: proposal.providerName,
    kind: proposal.kind,
    code: proposal.code,
    label: proposal.label,
    verticalCode: proposal.verticalCode,
    serviceId: proposal.serviceId,
    rejectionReason: decision === "REJECTED" ? rejectionReason?.trim() : undefined,
    decision,
  });

  const updated = (await listCatalogProposals()).find((item) => item.id === id);
  if (!updated) throw new ProposalError("Predlog nije pronađen.", 404);
  return updated;
}

export class ProposalError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ProposalError";
    this.status = status;
  }
}
