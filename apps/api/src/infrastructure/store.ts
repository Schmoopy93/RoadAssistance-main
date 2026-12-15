import { randomUUID } from "node:crypto";
import type { InterventionCode } from "@pomoc-na-putu/shared";
import {
  defaultCategoriesForType,
  workStatusToAvailable,
  type ProviderWorkStatus,
} from "../domain/provider-fleet.service.js";

export type RequestStatus =
  | "CREATED"
  | "MATCHING"
  | "ASSIGNED"
  | "EN_ROUTE"
  | "ON_SITE"
  | "COMPLETED"
  | "CANCELLED";
export type ReservationStatus = "AUTHORIZED" | "CAPTURED" | "CANCELLED";

export interface StoredRequest {
  id: string;
  customerId: string;
  category: string;
  description?: string;
  latitude: number;
  longitude: number;
  status: RequestStatus;
  quoteAmount: number;
  currency: string;
  etaMinutes: number;
  providerId?: string;
  completionPinHash?: string;
  completionPinExpiresAt?: Date;
  matchingExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredProvider {
  id: string;
  userId: string;
  name: string;
  type: string;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED";
  workStatus: ProviderWorkStatus;
  acceptedCategories: InterventionCode[];
  ratingAverage: number;
  latitude: number;
  longitude: number;
  serviceRadiusKm: number;
  available: boolean;
}

export interface StoredReservation {
  id: string;
  requestId: string;
  amount: number;
  currency: string;
  status: ReservationStatus;
  authorizedAt?: Date;
  capturedAt?: Date;
}

export interface StoredRating {
  id: string;
  requestId: string;
  fromUserId: string;
  toUserId: string;
  score: number;
  comment?: string;
}

export interface IStore {
  createRequest(data: Omit<StoredRequest, "id" | "createdAt" | "updatedAt">): Promise<StoredRequest>;
  findRequestById(id: string): Promise<StoredRequest | null>;
  updateRequest(id: string, data: Partial<StoredRequest>): Promise<StoredRequest>;
  tryAssignProvider(
    id: string,
    providerId: string,
    extras?: Partial<Pick<StoredRequest, "completionPinHash" | "completionPinExpiresAt" | "status">>
  ): Promise<StoredRequest | null>;

  findVerifiedAvailableProviders(): Promise<StoredProvider[]>;
  listProviders(): Promise<StoredProvider[]>;
  findProviderById(id: string): Promise<StoredProvider | null>;
  createProvider(
    data: Omit<StoredProvider, "id" | "available"> & { id?: string }
  ): Promise<StoredProvider>;
  updateProvider(id: string, data: Partial<StoredProvider>): Promise<StoredProvider>;

  findReservationByRequestId(requestId: string): Promise<StoredReservation | null>;
  createReservation(requestId: string, amount: number): Promise<StoredReservation>;
  updateReservation(requestId: string, data: Partial<StoredReservation>): Promise<StoredReservation>;

  createRating(data: Omit<StoredRating, "id">): Promise<StoredRating>;
}

// ─── In-memory implementation ────────────────────────────────────────────────

class InMemoryStore implements IStore {
  private requests = new Map<string, StoredRequest>();
  private providers = new Map<string, StoredProvider>([
    ["provider-1", {
      id: "provider-1",
      userId: "user-p1",
      name: "Marko Pomoć",
      type: "ROADSIDE_HELPER",
      verificationStatus: "VERIFIED",
      workStatus: "ONLINE_AVAILABLE",
      acceptedCategories: defaultCategoriesForType("ROADSIDE_HELPER"),
      ratingAverage: 4.8,
      latitude: 44.8176,
      longitude: 20.4633,
      serviceRadiusKm: 15,
      available: true,
    }],
    ["provider-2", {
      id: "provider-2",
      userId: "user-p2",
      name: "AutoMaster Beograd",
      type: "PROFESSIONAL",
      verificationStatus: "VERIFIED",
      workStatus: "ONLINE_AVAILABLE",
      acceptedCategories: defaultCategoriesForType("PROFESSIONAL"),
      ratingAverage: 4.6,
      latitude: 44.8125,
      longitude: 20.4759,
      serviceRadiusKm: 25,
      available: true,
    }],
    ["provider-3", {
      id: "provider-3",
      userId: "user-p3",
      name: "Brza Pomoć NS",
      type: "ROADSIDE_HELPER",
      verificationStatus: "PENDING",
      workStatus: "OFFLINE",
      acceptedCategories: defaultCategoriesForType("ROADSIDE_HELPER"),
      ratingAverage: 4.9,
      latitude: 45.2671,
      longitude: 19.8335,
      serviceRadiusKm: 20,
      available: false,
    }],
  ]);
  private reservations = new Map<string, StoredReservation>();
  private ratings = new Map<string, StoredRating>();

  async createRequest(data: Omit<StoredRequest, "id" | "createdAt" | "updatedAt">): Promise<StoredRequest> {
    const record: StoredRequest = { ...data, id: randomUUID(), createdAt: new Date(), updatedAt: new Date() };
    this.requests.set(record.id, record);
    return record;
  }

  async findRequestById(id: string): Promise<StoredRequest | null> {
    return this.requests.get(id) ?? null;
  }

  async updateRequest(id: string, data: Partial<StoredRequest>): Promise<StoredRequest> {
    const existing = this.requests.get(id);
    if (!existing) throw new Error(`Request ${id} not found`);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    this.requests.set(id, updated);
    return updated;
  }

  async tryAssignProvider(
    id: string,
    providerId: string,
    extras: Partial<Pick<StoredRequest, "completionPinHash" | "completionPinExpiresAt" | "status">> = {}
  ): Promise<StoredRequest | null> {
    const existing = this.requests.get(id);
    if (!existing || existing.status !== "MATCHING") return null;
    const updated: StoredRequest = {
      ...existing,
      ...extras,
      status: extras.status ?? "ASSIGNED",
      providerId,
      updatedAt: new Date(),
    };
    this.requests.set(id, updated);
    return updated;
  }

  async findVerifiedAvailableProviders(): Promise<StoredProvider[]> {
    return [...this.providers.values()].filter(
      (p) =>
        p.verificationStatus === "VERIFIED" &&
        p.workStatus === "ONLINE_AVAILABLE"
    );
  }

  async listProviders(): Promise<StoredProvider[]> {
    return [...this.providers.values()];
  }

  async findProviderById(id: string): Promise<StoredProvider | null> {
    return this.providers.get(id) ?? null;
  }

  async createProvider(
    data: Omit<StoredProvider, "id" | "available"> & { id?: string }
  ): Promise<StoredProvider> {
    const id = data.id ?? randomUUID();
    const record: StoredProvider = {
      id,
      userId: data.userId,
      name: data.name,
      type: data.type,
      verificationStatus: data.verificationStatus,
      workStatus: data.workStatus,
      acceptedCategories: data.acceptedCategories,
      ratingAverage: data.ratingAverage,
      latitude: data.latitude,
      longitude: data.longitude,
      serviceRadiusKm: data.serviceRadiusKm,
      available: workStatusToAvailable(data.workStatus),
    };
    this.providers.set(id, record);
    return record;
  }

  async updateProvider(id: string, data: Partial<StoredProvider>): Promise<StoredProvider> {
    const existing = this.providers.get(id);
    if (!existing) throw new Error(`Provider ${id} not found`);
    const updated: StoredProvider = { ...existing, ...data };
    if (data.workStatus) {
      updated.available = workStatusToAvailable(data.workStatus);
    } else if (typeof data.available === "boolean") {
      updated.workStatus = data.available ? "ONLINE_AVAILABLE" : "OFFLINE";
      updated.available = data.available;
    }
    this.providers.set(id, updated);
    return updated;
  }

  async findReservationByRequestId(requestId: string): Promise<StoredReservation | null> {
    return [...this.reservations.values()].find(r => r.requestId === requestId) ?? null;
  }

  async createReservation(requestId: string, amount: number): Promise<StoredReservation> {
    const record: StoredReservation = { id: randomUUID(), requestId, amount, currency: "RSD", status: "AUTHORIZED", authorizedAt: new Date() };
    this.reservations.set(record.id, record);
    return record;
  }

  async updateReservation(requestId: string, data: Partial<StoredReservation>): Promise<StoredReservation> {
    const existing = [...this.reservations.values()].find(r => r.requestId === requestId);
    if (!existing) throw new Error(`Reservation for request ${requestId} not found`);
    const updated = { ...existing, ...data };
    this.reservations.set(existing.id, updated);
    return updated;
  }

  async createRating(data: Omit<StoredRating, "id">): Promise<StoredRating> {
    const record: StoredRating = { ...data, id: randomUUID() };
    this.ratings.set(record.id, record);
    return record;
  }
}

// ─── Prisma implementation ────────────────────────────────────────────────────

class PrismaStore implements IStore {
  private prisma: import("../generated/prisma/client.js").PrismaClient;

  constructor(prisma: import("../generated/prisma/client.js").PrismaClient) {
    this.prisma = prisma;
  }

  async createRequest(data: Omit<StoredRequest, "id" | "createdAt" | "updatedAt">): Promise<StoredRequest> {
    await this.prisma.user.upsert({
      where: { id: data.customerId },
      create: {
        id: data.customerId,
        role: "CUSTOMER",
        status: "ACTIVE",
      },
      update: {},
    });
    const r = await this.prisma.roadsideRequest.create({
      data: {
        customerId: data.customerId,
        category: data.category,
        description: data.description,
        latitude: data.latitude,
        longitude: data.longitude,
        quoteAmount: data.quoteAmount,
        currency: data.currency,
        etaMinutes: data.etaMinutes,
        status: data.status as import("../generated/prisma/client.js").RequestStatus
      }
    });
    return this.mapRequest(r);
  }

  async findRequestById(id: string): Promise<StoredRequest | null> {
    const r = await this.prisma.roadsideRequest.findUnique({ where: { id } });
    return r ? this.mapRequest(r) : null;
  }

  async updateRequest(id: string, data: Partial<StoredRequest>): Promise<StoredRequest> {
    const r = await this.prisma.roadsideRequest.update({
      where: { id },
      data: {
        status: data.status as import("../generated/prisma/client.js").RequestStatus | undefined,
        providerId: data.providerId,
        completionPinHash: data.completionPinHash,
        completionPinExpiresAt: data.completionPinExpiresAt,
      }
    });
    return this.mapRequest(r);
  }

  async tryAssignProvider(
    id: string,
    providerId: string,
    extras: Partial<Pick<StoredRequest, "completionPinHash" | "completionPinExpiresAt" | "status">> = {}
  ): Promise<StoredRequest | null> {
    const rows = await this.prisma.roadsideRequest.updateMany({
      where: { id, status: "MATCHING" },
      data: {
        status: (extras.status ?? "ASSIGNED") as import("../generated/prisma/client.js").RequestStatus,
        providerId,
        completionPinHash: extras.completionPinHash,
        completionPinExpiresAt: extras.completionPinExpiresAt,
      }
    });
    if (rows.count === 0) return null;
    return this.findRequestById(id);
  }

  async findVerifiedAvailableProviders(): Promise<StoredProvider[]> {
    const providers = await this.prisma.providerProfile.findMany({
      where: {
        verificationStatus: "VERIFIED",
        workStatus: "ONLINE_AVAILABLE",
      },
      include: { user: true }
    });
    return providers.map(p => this.mapProvider(p));
  }

  async listProviders(): Promise<StoredProvider[]> {
    const providers = await this.prisma.providerProfile.findMany({
      include: { user: true },
      orderBy: { createdAt: "desc" },
    });
    return providers.map((p) => this.mapProvider(p));
  }

  async findProviderById(id: string): Promise<StoredProvider | null> {
    const p = await this.prisma.providerProfile.findUnique({ where: { id }, include: { user: true } });
    return p ? this.mapProvider(p) : null;
  }

  async createProvider(
    data: Omit<StoredProvider, "id" | "available"> & { id?: string }
  ): Promise<StoredProvider> {
    const userId = data.userId || randomUUID();
    await this.prisma.user.upsert({
      where: { id: userId },
      create: {
        id: userId,
        role: "PROVIDER",
        status: "ACTIVE",
        phone: data.name.startsWith("+") ? data.name : undefined,
      },
      update: { role: "PROVIDER" },
    });
    const created = await this.prisma.providerProfile.create({
      data: {
        id: data.id,
        userId,
        type: data.type as import("../generated/prisma/client.js").ProviderType,
        skills: data.acceptedCategories,
        serviceRadiusKm: data.serviceRadiusKm,
        verificationStatus: data.verificationStatus as import("../generated/prisma/client.js").VerificationStatus,
        workStatus: data.workStatus as import("../generated/prisma/client.js").ProviderWorkStatus,
        ratingAverage: data.ratingAverage,
        available: workStatusToAvailable(data.workStatus),
      },
      include: { user: true },
    });
    const mapped = this.mapProvider(created);
    return {
      ...mapped,
      name: data.name,
      latitude: data.latitude,
      longitude: data.longitude,
      acceptedCategories: data.acceptedCategories,
      workStatus: data.workStatus,
    };
  }

  async updateProvider(id: string, data: Partial<StoredProvider>): Promise<StoredProvider> {
    const workStatus = data.workStatus;
    const available =
      workStatus !== undefined
        ? workStatusToAvailable(workStatus)
        : data.available;
    const p = await this.prisma.providerProfile.update({
      where: { id },
      data: {
        available,
        workStatus: workStatus as import("../generated/prisma/client.js").ProviderWorkStatus | undefined,
        verificationStatus: data.verificationStatus as import("../generated/prisma/client.js").VerificationStatus | undefined,
        skills: data.acceptedCategories,
      },
      include: { user: true }
    });
    return this.mapProvider(p);
  }

  async findReservationByRequestId(requestId: string): Promise<StoredReservation | null> {
    const r = await this.prisma.paymentReservation.findUnique({ where: { requestId } });
    return r ? this.mapReservation(r) : null;
  }

  async createReservation(requestId: string, amount: number): Promise<StoredReservation> {
    const r = await this.prisma.paymentReservation.create({
      data: { requestId, amount, currency: "RSD", status: "AUTHORIZED", authorizedAt: new Date() }
    });
    return this.mapReservation(r);
  }

  async updateReservation(requestId: string, data: Partial<StoredReservation>): Promise<StoredReservation> {
    const r = await this.prisma.paymentReservation.update({
      where: { requestId },
      data: { status: data.status as import("../generated/prisma/client.js").ReservationStatus | undefined, capturedAt: data.capturedAt }
    });
    return this.mapReservation(r);
  }

  async createRating(data: Omit<StoredRating, "id">): Promise<StoredRating> {
    const r = await this.prisma.rating.create({ data });
    return { id: r.id, requestId: r.requestId, fromUserId: r.fromUserId, toUserId: r.toUserId, score: r.score, comment: r.comment ?? undefined };
  }

  private mapRequest(r: {
    id: string;
    customerId: string;
    category: string;
    description: string | null;
    latitude: { toNumber(): number };
    longitude: { toNumber(): number };
    status: string;
    quoteAmount: { toNumber(): number };
    currency: string;
    etaMinutes: number;
    providerId: string | null;
    completionPinHash?: string | null;
    completionPinExpiresAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): StoredRequest {
    return {
      id: r.id, customerId: r.customerId, category: r.category,
      description: r.description ?? undefined,
      latitude: r.latitude.toNumber(), longitude: r.longitude.toNumber(),
      status: r.status as RequestStatus, quoteAmount: r.quoteAmount.toNumber(),
      currency: r.currency, etaMinutes: r.etaMinutes,
      providerId: r.providerId ?? undefined,
      completionPinHash: r.completionPinHash ?? undefined,
      completionPinExpiresAt: r.completionPinExpiresAt ?? undefined,
      createdAt: r.createdAt, updatedAt: r.updatedAt
    };
  }

  private mapProvider(p: {
    id: string;
    userId: string;
    type: string;
    verificationStatus: string;
    workStatus?: string;
    skills?: string[];
    ratingAverage: { toNumber(): number };
    serviceRadiusKm: { toNumber(): number };
    available: boolean;
    user: { phone: string | null };
  }): StoredProvider {
    const workStatus = (p.workStatus as ProviderWorkStatus | undefined) ??
      (p.available ? "ONLINE_AVAILABLE" : "OFFLINE");
    const acceptedCategories = (p.skills?.length
      ? p.skills
      : defaultCategoriesForType(p.type)) as InterventionCode[];
    return {
      id: p.id,
      userId: p.userId,
      name: p.user.phone ?? p.id,
      type: p.type,
      verificationStatus: p.verificationStatus as StoredProvider["verificationStatus"],
      workStatus,
      acceptedCategories,
      ratingAverage: p.ratingAverage.toNumber(),
      latitude: 44.8176,
      longitude: 20.4633,
      serviceRadiusKm: p.serviceRadiusKm.toNumber(),
      available: workStatusToAvailable(workStatus),
    };
  }

  private mapReservation(r: { id: string; requestId: string; amount: { toNumber(): number }; currency: string; status: string; authorizedAt: Date | null; capturedAt: Date | null }): StoredReservation {
    return {
      id: r.id, requestId: r.requestId, amount: r.amount.toNumber(),
      currency: r.currency, status: r.status as ReservationStatus,
      authorizedAt: r.authorizedAt ?? undefined, capturedAt: r.capturedAt ?? undefined
    };
  }
}

// ─── Factory ──────────────────────────────────────────────────────────────────

let _store: IStore | null = null;

export async function getStore(): Promise<IStore> {
  if (_store) return _store;

  const useDatabase =
    process.env.USE_DATABASE === "true" && Boolean(process.env.DATABASE_URL);

  if (!useDatabase) {
    console.warn(
      "[store] Using in-memory store (set USE_DATABASE=true and DATABASE_URL for PostgreSQL)"
    );
    _store = new InMemoryStore();
    return _store;
  }

  try {
    const { PrismaPg } = await import("@prisma/adapter-pg");
    const { PrismaClient } = await import("../generated/prisma/client.js");
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
    const prisma = new PrismaClient({ adapter });
    await prisma.$connect();
    _store = new PrismaStore(prisma);
    console.log("[store] Connected to PostgreSQL");
    return _store;
  } catch (err) {
    console.warn("[store] PostgreSQL unavailable, falling back to in-memory store:", (err as Error).message);
    _store = new InMemoryStore();
    return _store;
  }
}
