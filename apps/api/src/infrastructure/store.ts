import { randomUUID } from "node:crypto";
import {
  findCatalogJobType,
  findCatalogVertical,
} from "../domain/catalog.service.js";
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

export type QuoteProposalStatus = "NONE" | "PENDING" | "ACCEPTED" | "DECLINED";
export type ServicePricingModel = "FIXED" | "FROM" | "RANGE";
export type SubscriptionPlanCode = "FREE_CREDITS" | "PRO_MONTHLY" | "ZONE_PARTNER";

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
  scheduledAt?: Date;
  proposedQuoteAmount?: number;
  proposedQuoteReason?: string;
  proposedQuoteStatus?: QuoteProposalStatus;
  intakePhotos?: string[];
  intakeAnswers?: Record<string, string>;
  contactRevealedAt?: Date;
  completionPinHash?: string;
  completionPinExpiresAt?: Date;
  matchingExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredAvailabilityWindow {
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
}

export interface StoredProvider {
  id: string;
  userId: string;
  phone?: string;
  name: string;
  bio?: string;
  avatarUrl?: string | null;
  serviceArea?: string;
  passwordHash?: string;
  createdAt?: Date;
  type: string;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED";
  workStatus: ProviderWorkStatus;
  acceptedCategories: string[];
  ratingAverage: number;
  latitude: number;
  longitude: number;
  serviceRadiusKm: number;
  available: boolean;
}

export interface StoredProviderService {
  id: string;
  providerId: string;
  jobTypeId?: string;
  name: string;
  description?: string;
  priceRsd: number;
  priceToRsd?: number;
  pricingModel: ServicePricingModel;
  includesNote?: string;
  excludesNote?: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredProviderSubscription {
  id: string;
  providerId: string;
  plan: SubscriptionPlanCode;
  activeFrom: Date;
  activeTo?: Date;
  zoneCode?: string;
}

export interface StoredProviderOffer {
  id: string;
  requestId: string;
  providerId: string;
  status: "SENT" | "ACCEPTED" | "DECLINED" | "EXPIRED";
  expiresAt: Date;
  createdAt: Date;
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
  listMatchingRequests(): Promise<StoredRequest[]>;
  updateRequest(id: string, data: Partial<StoredRequest>): Promise<StoredRequest>;
  clearMatchingQuoteProposal(id: string): Promise<StoredRequest>;
  tryAssignProvider(
    id: string,
    providerId: string,
    extras?: Partial<Pick<StoredRequest, "completionPinHash" | "completionPinExpiresAt" | "status">>
  ): Promise<StoredRequest | null>;

  findVerifiedAvailableProviders(): Promise<StoredProvider[]>;
  listProviders(): Promise<StoredProvider[]>;
  findProviderById(id: string): Promise<StoredProvider | null>;
  findProviderByPhone(phone: string): Promise<StoredProvider | null>;
  listRequestsForProvider(providerId: string): Promise<StoredRequest[]>;
  listScheduledRequestsForProvider(providerId: string, from: Date, to: Date): Promise<StoredRequest[]>;
  listBookedScheduleStarts(providerId: string, from: Date, to: Date, excludeRequestId?: string): Promise<Date[]>;
  listAvailabilityWindows(providerId: string): Promise<StoredAvailabilityWindow[]>;
  replaceAvailabilityWindows(providerId: string, windows: StoredAvailabilityWindow[]): Promise<StoredAvailabilityWindow[]>;
  createProviderSession(providerId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  replaceProviderSession(providerId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  findProviderBySessionToken(tokenHash: string): Promise<StoredProvider | null>;
  deleteProviderSession(tokenHash: string): Promise<void>;
  listActiveProviderSessionIds(): Promise<string[]>;
  listProviderServices(providerId: string): Promise<StoredProviderService[]>;
  createProviderService(data: Omit<StoredProviderService, "id" | "createdAt" | "updatedAt"> & { jobTypeCode?: string }): Promise<StoredProviderService>;
  updateProviderService(
    providerId: string,
    serviceId: string,
    data: Partial<Pick<StoredProviderService, "name" | "description" | "priceRsd" | "priceToRsd" | "pricingModel" | "includesNote" | "excludesNote" | "active">>
  ): Promise<StoredProviderService | null>;
  deleteProviderService(providerId: string, serviceId: string): Promise<boolean>;
  getProviderSubscription(providerId: string): Promise<StoredProviderSubscription | null>;
  upsertProviderSubscription(
    providerId: string,
    data: { plan: SubscriptionPlanCode; activeFrom: Date; activeTo?: Date | null; zoneCode?: string | null }
  ): Promise<StoredProviderSubscription>;
  getUserBypassStrikes(userId: string): Promise<number>;
  incrementUserBypassStrike(userId: string): Promise<{ strikeCount: number; status: string }>;
  findUserPhone(userId: string): Promise<string | null>;
  createProviderOffer(requestId: string, providerId: string, expiresAt: Date): Promise<StoredProviderOffer>;
  findPendingOffer(requestId: string, providerId: string): Promise<StoredProviderOffer | null>;
  listPendingOffersForProvider(providerId: string): Promise<Array<StoredProviderOffer & { request: StoredRequest }>>;
  updateProviderOffer(offerId: string, status: StoredProviderOffer["status"]): Promise<StoredProviderOffer>;
  createProvider(
    data: Omit<StoredProvider, "id" | "available"> & { id?: string }
  ): Promise<StoredProvider>;
  updateProvider(id: string, data: Partial<StoredProvider>): Promise<StoredProvider>;

  findReservationByRequestId(requestId: string): Promise<StoredReservation | null>;
  createReservation(requestId: string, amount: number): Promise<StoredReservation>;
  updateReservation(requestId: string, data: Partial<StoredReservation>): Promise<StoredReservation>;

  createRating(data: Omit<StoredRating, "id">): Promise<StoredRating>;
  countRatingsForUser(userId: string): Promise<number>;
}

// ─── In-memory implementation ────────────────────────────────────────────────

class InMemoryStore implements IStore {
  private requests = new Map<string, StoredRequest>();
  private availabilityByProvider = new Map<string, StoredAvailabilityWindow[]>();
  private providers = new Map<string, StoredProvider>([
    ["provider-1", {
      id: "provider-1",
      userId: "user-p1",
      name: "Marko Pomoć",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      type: "ROADSIDE_HELPER",
      verificationStatus: "VERIFIED",
      workStatus: "ONLINE_AVAILABLE",
      acceptedCategories: defaultCategoriesForType("ROADSIDE_HELPER"),
      ratingAverage: 0,
      latitude: 44.8176,
      longitude: 20.4633,
      serviceRadiusKm: 15,
      available: true,
    }],
    ["provider-2", {
      id: "provider-2",
      userId: "user-p2",
      name: "AutoMaster Beograd",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      type: "PROFESSIONAL",
      verificationStatus: "VERIFIED",
      workStatus: "ONLINE_AVAILABLE",
      acceptedCategories: defaultCategoriesForType("PROFESSIONAL"),
      ratingAverage: 0,
      latitude: 44.8125,
      longitude: 20.4759,
      serviceRadiusKm: 25,
      available: true,
    }],
    ["provider-3", {
      id: "provider-3",
      userId: "user-p3",
      name: "Brza Pomoć NS",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      type: "ROADSIDE_HELPER",
      verificationStatus: "PENDING",
      workStatus: "OFFLINE",
      acceptedCategories: defaultCategoriesForType("ROADSIDE_HELPER"),
      ratingAverage: 0,
      latitude: 45.2671,
      longitude: 19.8335,
      serviceRadiusKm: 20,
      available: false,
    }],
  ]);
  private reservations = new Map<string, StoredReservation>();
  private ratings = new Map<string, StoredRating>();
  private providerSessions = new Map<string, { providerId: string; expiresAt: Date }>();
  private providerServices = new Map<string, StoredProviderService>();
  private providerOffers = new Map<string, StoredProviderOffer>();
  private subscriptions = new Map<string, StoredProviderSubscription>();
  private userStrikes = new Map<string, { strikeCount: number; status: string }>();

  constructor() {
    const now = new Date();
    const demoServices: Array<Omit<StoredProviderService, "createdAt" | "updatedAt"> & { id: string }> = [
      { id: "service-1a", providerId: "provider-1", name: "Paljenje akumulatora", description: "Start na kablove", priceRsd: 2000, pricingModel: "FIXED", includesNote: "Dolazak i osnovni start", excludesNote: "Novi akumulator se doplaćuje", active: true },
      { id: "service-1b", providerId: "provider-1", name: "Zamena gume", description: "Zamena ili krpljenje", priceRsd: 2500, priceToRsd: 4500, pricingModel: "RANGE", includesNote: "Dolazak i zamena točka", excludesNote: "Nova guma / krpljenje posebno", active: true },
      { id: "service-2a", providerId: "provider-2", name: "Šlep služba", description: "Prevoz do servisa", priceRsd: 5500, pricingModel: "FROM", includesNote: "Izlazak i utovar u zoni", excludesNote: "Dodatni km i noćna tarifa posebno", active: true },
      { id: "service-2b", providerId: "provider-2", name: "Mehaničar na terenu", description: "Hitna dijagnostika", priceRsd: 4500, priceToRsd: 12000, pricingModel: "RANGE", includesNote: "Pregled i osnovna intervencija", excludesNote: "Delovi i dodatni rad po potvrdi", active: true },
    ];
    for (const service of demoServices) {
      this.providerServices.set(service.id, { ...service, createdAt: now, updatedAt: now });
    }
  }

  async createRequest(data: Omit<StoredRequest, "id" | "createdAt" | "updatedAt">): Promise<StoredRequest> {
    const record: StoredRequest = { ...data, id: randomUUID(), createdAt: new Date(), updatedAt: new Date() };
    this.requests.set(record.id, record);
    return record;
  }

  async findRequestById(id: string): Promise<StoredRequest | null> {
    return this.requests.get(id) ?? null;
  }

  async listMatchingRequests(): Promise<StoredRequest[]> {
    const now = Date.now();
    return [...this.requests.values()].filter(
      (request) =>
        request.status === "MATCHING" &&
        !request.providerId &&
        (!request.matchingExpiresAt || request.matchingExpiresAt.getTime() > now)
    );
  }

  async updateRequest(id: string, data: Partial<StoredRequest>): Promise<StoredRequest> {
    const existing = this.requests.get(id);
    if (!existing) throw new Error(`Request ${id} not found`);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    this.requests.set(id, updated);
    return updated;
  }

  async clearMatchingQuoteProposal(id: string): Promise<StoredRequest> {
    const existing = this.requests.get(id);
    if (!existing) throw new Error(`Request ${id} not found`);
    const updated: StoredRequest = {
      ...existing,
      providerId: undefined,
      proposedQuoteAmount: undefined,
      proposedQuoteReason: undefined,
      proposedQuoteStatus: "NONE",
      updatedAt: new Date(),
    };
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

  async findProviderByPhone(phone: string): Promise<StoredProvider | null> {
    return [...this.providers.values()].find((provider) => provider.phone === phone) ?? null;
  }

  async listRequestsForProvider(providerId: string): Promise<StoredRequest[]> {
    return [...this.requests.values()]
      .filter((request) => request.providerId === providerId)
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  }

  async listScheduledRequestsForProvider(providerId: string, from: Date, to: Date): Promise<StoredRequest[]> {
    return [...this.requests.values()]
      .filter((request) =>
        request.providerId === providerId &&
        request.scheduledAt != null &&
        request.scheduledAt.getTime() >= from.getTime() &&
        request.scheduledAt.getTime() < to.getTime()
      )
      .sort((a, b) => (a.scheduledAt?.getTime() ?? 0) - (b.scheduledAt?.getTime() ?? 0));
  }

  async listBookedScheduleStarts(
    providerId: string,
    from: Date,
    to: Date,
    excludeRequestId?: string
  ): Promise<Date[]> {
    return [...this.requests.values()]
      .filter((request) =>
        request.providerId === providerId &&
        request.id !== excludeRequestId &&
        request.scheduledAt != null &&
        request.scheduledAt.getTime() >= from.getTime() &&
        request.scheduledAt.getTime() < to.getTime() &&
        !["COMPLETED", "CANCELLED"].includes(request.status)
      )
      .map((request) => request.scheduledAt!)
      .sort((a, b) => a.getTime() - b.getTime());
  }

  async listAvailabilityWindows(providerId: string): Promise<StoredAvailabilityWindow[]> {
    return [...(this.availabilityByProvider.get(providerId) ?? [])];
  }

  async replaceAvailabilityWindows(
    providerId: string,
    windows: StoredAvailabilityWindow[]
  ): Promise<StoredAvailabilityWindow[]> {
    const next = windows.map((window) => ({ ...window }));
    this.availabilityByProvider.set(providerId, next);
    return next;
  }

  async createProviderSession(providerId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    this.providerSessions.set(tokenHash, { providerId, expiresAt });
  }

  async replaceProviderSession(providerId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    for (const [existingToken, session] of this.providerSessions) {
      if (session.providerId === providerId) this.providerSessions.delete(existingToken);
    }
    this.providerSessions.set(tokenHash, { providerId, expiresAt });
  }

  async findProviderBySessionToken(tokenHash: string): Promise<StoredProvider | null> {
    const session = this.providerSessions.get(tokenHash);
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      if (session) this.providerSessions.delete(tokenHash);
      return null;
    }
    return this.providers.get(session.providerId) ?? null;
  }

  async deleteProviderSession(tokenHash: string): Promise<void> {
    this.providerSessions.delete(tokenHash);
  }

  async listActiveProviderSessionIds(): Promise<string[]> {
    const now = Date.now();
    const active = new Set<string>();
    for (const [tokenHash, session] of this.providerSessions) {
      if (session.expiresAt.getTime() <= now) {
        this.providerSessions.delete(tokenHash);
        continue;
      }
      active.add(session.providerId);
    }
    return [...active];
  }

  async listProviderServices(providerId: string): Promise<StoredProviderService[]> {
    return [...this.providerServices.values()]
      .filter((service) => service.providerId === providerId)
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  }

  async createProviderService(
    data: Omit<StoredProviderService, "id" | "createdAt" | "updatedAt"> & { jobTypeCode?: string }
  ): Promise<StoredProviderService> {
    const now = new Date();
    const jobTypeId = data.jobTypeId
      ?? (data.jobTypeCode ? findCatalogJobType(data.jobTypeCode)?.id : undefined);
    const { jobTypeCode: _jobTypeCode, ...rest } = data;
    const service = { ...rest, jobTypeId, id: randomUUID(), createdAt: now, updatedAt: now };
    this.providerServices.set(service.id, service);
    return service;
  }

  async updateProviderService(
    providerId: string,
    serviceId: string,
    data: Partial<Pick<StoredProviderService, "name" | "description" | "priceRsd" | "priceToRsd" | "pricingModel" | "includesNote" | "excludesNote" | "active">>
  ): Promise<StoredProviderService | null> {
    const existing = this.providerServices.get(serviceId);
    if (!existing || existing.providerId !== providerId) return null;
    const updated = { ...existing, ...data, updatedAt: new Date() };
    this.providerServices.set(serviceId, updated);
    return updated;
  }

  async deleteProviderService(providerId: string, serviceId: string): Promise<boolean> {
    const existing = this.providerServices.get(serviceId);
    if (!existing || existing.providerId !== providerId) return false;
    return this.providerServices.delete(serviceId);
  }

  async getProviderSubscription(providerId: string): Promise<StoredProviderSubscription | null> {
    return this.subscriptions.get(providerId) ?? null;
  }

  async upsertProviderSubscription(
    providerId: string,
    data: { plan: SubscriptionPlanCode; activeFrom: Date; activeTo?: Date | null; zoneCode?: string | null }
  ): Promise<StoredProviderSubscription> {
    const existing = this.subscriptions.get(providerId);
    const next: StoredProviderSubscription = {
      id: existing?.id ?? randomUUID(),
      providerId,
      plan: data.plan,
      activeFrom: data.activeFrom,
      activeTo: data.activeTo ?? undefined,
      zoneCode: data.zoneCode ?? undefined,
    };
    this.subscriptions.set(providerId, next);
    return next;
  }

  async getUserBypassStrikes(userId: string): Promise<number> {
    return this.userStrikes.get(userId)?.strikeCount ?? 0;
  }

  async incrementUserBypassStrike(userId: string): Promise<{ strikeCount: number; status: string }> {
    const current = this.userStrikes.get(userId) ?? { strikeCount: 0, status: "ACTIVE" };
    const strikeCount = current.strikeCount + 1;
    const status = strikeCount >= 3 ? "FLAGGED" : current.status;
    const next = { strikeCount, status };
    this.userStrikes.set(userId, next);
    return next;
  }

  async findUserPhone(userId: string): Promise<string | null> {
    return null;
  }

  async createProviderOffer(requestId: string, providerId: string, expiresAt: Date): Promise<StoredProviderOffer> {
    const offer: StoredProviderOffer = {
      id: randomUUID(),
      requestId,
      providerId,
      status: "SENT",
      expiresAt,
      createdAt: new Date(),
    };
    this.providerOffers.set(offer.id, offer);
    return offer;
  }

  async findPendingOffer(requestId: string, providerId: string): Promise<StoredProviderOffer | null> {
    const offer = [...this.providerOffers.values()].find(
      (item) => item.requestId === requestId &&
        item.providerId === providerId &&
        item.status === "SENT" &&
        item.expiresAt.getTime() > Date.now()
    );
    return offer ?? null;
  }

  async listPendingOffersForProvider(providerId: string): Promise<Array<StoredProviderOffer & { request: StoredRequest }>> {
    return [...this.providerOffers.values()]
      .filter((offer) => offer.providerId === providerId && offer.status === "SENT" && offer.expiresAt.getTime() > Date.now())
      .map((offer) => ({ ...offer, request: this.requests.get(offer.requestId)! }))
      .filter((offer) => Boolean(offer.request));
  }

  async updateProviderOffer(offerId: string, status: StoredProviderOffer["status"]): Promise<StoredProviderOffer> {
    const existing = this.providerOffers.get(offerId);
    if (!existing) throw new Error(`Offer ${offerId} not found`);
    const updated = { ...existing, status };
    this.providerOffers.set(offerId, updated);
    return updated;
  }

  async createProvider(
    data: Omit<StoredProvider, "id" | "available"> & { id?: string }
  ): Promise<StoredProvider> {
    const id = data.id ?? randomUUID();
    const record: StoredProvider = {
      id,
      userId: data.userId,
      phone: data.phone,
      name: data.name,
      bio: data.bio,
      avatarUrl: data.avatarUrl ?? null,
      serviceArea: data.serviceArea,
      passwordHash: data.passwordHash,
      createdAt: new Date(),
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
    const cleaned = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined)
    ) as Partial<StoredProvider>;
    const updated: StoredProvider = { ...existing, ...cleaned };
    if (cleaned.workStatus) {
      updated.available = workStatusToAvailable(cleaned.workStatus);
    } else if (typeof cleaned.available === "boolean") {
      updated.workStatus = cleaned.available ? "ONLINE_AVAILABLE" : "OFFLINE";
      updated.available = cleaned.available;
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
    const existingForRequest = [...this.ratings.values()].find(
      (entry) => entry.requestId === data.requestId && entry.fromUserId === data.fromUserId
    );
    if (existingForRequest) {
      return existingForRequest;
    }

    const record: StoredRating = { ...data, id: randomUUID() };
    this.ratings.set(record.id, record);

    const scores = [...this.ratings.values()]
      .filter((entry) => entry.toUserId === data.toUserId)
      .map((entry) => entry.score);
    if (scores.length > 0) {
      const average = Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10;
      const provider = [...this.providers.values()].find((item) => item.userId === data.toUserId);
      if (provider) {
        provider.ratingAverage = average;
        this.providers.set(provider.id, provider);
      }
    }

    return record;
  }

  async countRatingsForUser(userId: string): Promise<number> {
    return [...this.ratings.values()].filter((entry) => entry.toUserId === userId).length;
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
        providerId: data.providerId,
        quoteAmount: data.quoteAmount,
        currency: data.currency,
        etaMinutes: data.etaMinutes,
        scheduledAt: data.scheduledAt,
        intakePhotos: data.intakePhotos ?? undefined,
        intakeAnswers: data.intakeAnswers ?? undefined,
        status: data.status as import("../generated/prisma/client.js").RequestStatus,
        matchingExpiresAt: data.matchingExpiresAt,
      }
    });
    return this.mapRequest(r);
  }

  async findRequestById(id: string): Promise<StoredRequest | null> {
    const r = await this.prisma.roadsideRequest.findUnique({ where: { id } });
    return r ? this.mapRequest(r) : null;
  }

  async listMatchingRequests(): Promise<StoredRequest[]> {
    const requests = await this.prisma.roadsideRequest.findMany({
      where: {
        status: "MATCHING",
        providerId: null,
        OR: [
          { matchingExpiresAt: null },
          { matchingExpiresAt: { gt: new Date() } },
        ],
      },
      orderBy: { createdAt: "desc" },
    });
    return requests.map((request) => this.mapRequest(request));
  }

  async updateRequest(id: string, data: Partial<StoredRequest>): Promise<StoredRequest> {
    const r = await this.prisma.roadsideRequest.update({
      where: { id },
      data: {
        status: data.status as import("../generated/prisma/client.js").RequestStatus | undefined,
        providerId: data.providerId,
        scheduledAt: data.scheduledAt,
        quoteAmount: data.quoteAmount,
        proposedQuoteAmount: data.proposedQuoteAmount,
        proposedQuoteReason: data.proposedQuoteReason,
        proposedQuoteStatus: data.proposedQuoteStatus as import("../generated/prisma/client.js").QuoteProposalStatus | undefined,
        intakePhotos: data.intakePhotos ?? undefined,
        intakeAnswers: data.intakeAnswers ?? undefined,
        contactRevealedAt: data.contactRevealedAt,
        completionPinHash: data.completionPinHash,
        completionPinExpiresAt: data.completionPinExpiresAt,
        matchingExpiresAt: data.matchingExpiresAt,
      }
    });
    return this.mapRequest(r);
  }

  async clearMatchingQuoteProposal(id: string): Promise<StoredRequest> {
    const r = await this.prisma.roadsideRequest.update({
      where: { id },
      data: {
        providerId: null,
        proposedQuoteAmount: null,
        proposedQuoteReason: null,
        proposedQuoteStatus: "NONE",
      },
    });
    return this.mapRequest(r);
  }

  async tryAssignProvider(
    id: string,
    providerId: string,
    extras: Partial<Pick<StoredRequest, "completionPinHash" | "completionPinExpiresAt" | "status">> = {}
  ): Promise<StoredRequest | null> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.roadsideRequest.updateMany({
        where: { id, status: "MATCHING" },
        data: {
          status: (extras.status ?? "ASSIGNED") as import("../generated/prisma/client.js").RequestStatus,
          providerId,
          completionPinHash: extras.completionPinHash,
          completionPinExpiresAt: extras.completionPinExpiresAt,
        }
      });
      if (rows.count === 0) return null;

      await tx.assignment.create({ data: { requestId: id, providerId } });
      const request = await tx.roadsideRequest.findUnique({ where: { id } });
      return request ? this.mapRequest(request) : null;
    });
  }

  async findVerifiedAvailableProviders(): Promise<StoredProvider[]> {
    const providers = await this.prisma.providerProfile.findMany({
      where: {
        verificationStatus: "VERIFIED",
        workStatus: "ONLINE_AVAILABLE",
      },
      orderBy: { createdAt: "desc" },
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

  async findProviderByPhone(phone: string): Promise<StoredProvider | null> {
    const provider = await this.prisma.providerProfile.findFirst({
      where: { user: { phone } },
      include: { user: true },
    });
    return provider ? this.mapProvider(provider) : null;
  }

  async listRequestsForProvider(providerId: string): Promise<StoredRequest[]> {
    const requests = await this.prisma.roadsideRequest.findMany({
      where: { providerId },
      orderBy: { createdAt: "desc" },
    });
    return requests.map((request) => this.mapRequest(request));
  }

  async listScheduledRequestsForProvider(providerId: string, from: Date, to: Date): Promise<StoredRequest[]> {
    const requests = await this.prisma.roadsideRequest.findMany({
      where: {
        providerId,
        scheduledAt: { gte: from, lt: to },
      },
      orderBy: { scheduledAt: "asc" },
    });
    return requests.map((request) => this.mapRequest(request));
  }

  async listBookedScheduleStarts(
    providerId: string,
    from: Date,
    to: Date,
    excludeRequestId?: string
  ): Promise<Date[]> {
    const requests = await this.prisma.roadsideRequest.findMany({
      where: {
        providerId,
        scheduledAt: { gte: from, lt: to },
        status: { notIn: ["COMPLETED", "CANCELLED"] },
        ...(excludeRequestId ? { id: { not: excludeRequestId } } : {}),
      },
      select: { scheduledAt: true },
      orderBy: { scheduledAt: "asc" },
    });
    return requests
      .map((request) => request.scheduledAt)
      .filter((value): value is Date => value != null);
  }

  async listAvailabilityWindows(providerId: string): Promise<StoredAvailabilityWindow[]> {
    const windows = await this.prisma.providerAvailabilityWindow.findMany({
      where: { providerId },
      orderBy: [{ dayOfWeek: "asc" }, { startMinutes: "asc" }],
    });
    return windows.map((window) => ({
      dayOfWeek: window.dayOfWeek,
      startMinutes: window.startMinutes,
      endMinutes: window.endMinutes,
    }));
  }

  async replaceAvailabilityWindows(
    providerId: string,
    windows: StoredAvailabilityWindow[]
  ): Promise<StoredAvailabilityWindow[]> {
    await this.prisma.$transaction(async (tx) => {
      await tx.providerAvailabilityWindow.deleteMany({ where: { providerId } });
      if (windows.length > 0) {
        await tx.providerAvailabilityWindow.createMany({
          data: windows.map((window) => ({
            providerId,
            dayOfWeek: window.dayOfWeek,
            startMinutes: window.startMinutes,
            endMinutes: window.endMinutes,
          })),
        });
      }
    });
    return this.listAvailabilityWindows(providerId);
  }

  async createProviderSession(providerId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.prisma.providerSession.create({
      data: { providerId, tokenHash, expiresAt },
    });
  }

  async replaceProviderSession(providerId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.providerSession.deleteMany({ where: { providerId } }),
      this.prisma.providerSession.create({ data: { providerId, tokenHash, expiresAt } }),
    ]);
  }

  async findProviderBySessionToken(tokenHash: string): Promise<StoredProvider | null> {
    const session = await this.prisma.providerSession.findUnique({
      where: { tokenHash },
      include: { provider: { include: { user: true } } },
    });
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      if (session) {
        await this.prisma.providerSession.delete({ where: { tokenHash } });
      }
      return null;
    }
    return this.mapProvider(session.provider);
  }

  async deleteProviderSession(tokenHash: string): Promise<void> {
    await this.prisma.providerSession.deleteMany({ where: { tokenHash } });
  }

  async listActiveProviderSessionIds(): Promise<string[]> {
    const now = new Date();
    await this.prisma.providerSession.deleteMany({ where: { expiresAt: { lte: now } } });
    const sessions = await this.prisma.providerSession.findMany({
      where: { expiresAt: { gt: now } },
      select: { providerId: true },
      distinct: ["providerId"],
    });
    return sessions.map((session) => session.providerId);
  }

  async listProviderServices(providerId: string): Promise<StoredProviderService[]> {
    const services = await this.prisma.providerService.findMany({
      where: { providerId },
      orderBy: { createdAt: "desc" },
    });
    return services.map((service) => this.mapProviderService(service));
  }

  async createProviderService(
    data: Omit<StoredProviderService, "id" | "createdAt" | "updatedAt"> & { jobTypeCode?: string }
  ): Promise<StoredProviderService> {
    let jobTypeId = data.jobTypeId;
    if (!jobTypeId && data.jobTypeCode) {
      const catalogDb = this.prisma as typeof this.prisma & {
        serviceJobType?: {
          findUnique: (args: unknown) => Promise<{ id: string } | null>;
        };
      };
      const row = catalogDb.serviceJobType
        ? await catalogDb.serviceJobType.findUnique({
            where: { code: data.jobTypeCode },
            select: { id: true },
          }).catch(() => null)
        : null;
      jobTypeId = row?.id;
    }
    const service = await this.prisma.providerService.create({
      data: {
        providerId: data.providerId,
        name: data.name,
        description: data.description,
        priceRsd: data.priceRsd,
        priceToRsd: data.priceToRsd,
        pricingModel: data.pricingModel ?? "FIXED",
        includesNote: data.includesNote,
        excludesNote: data.excludesNote,
        active: data.active,
        ...(jobTypeId ? { jobTypeId } : {}),
      } as Parameters<typeof this.prisma.providerService.create>[0]["data"],
    });
    return this.mapProviderService(service);
  }

  async updateProviderService(
    providerId: string,
    serviceId: string,
    data: Partial<Pick<StoredProviderService, "name" | "description" | "priceRsd" | "priceToRsd" | "pricingModel" | "includesNote" | "excludesNote" | "active">>
  ): Promise<StoredProviderService | null> {
    const existing = await this.prisma.providerService.findFirst({
      where: { id: serviceId, providerId },
    });
    if (!existing) return null;
    const service = await this.prisma.providerService.update({
      where: { id: serviceId },
      data: {
        ...data,
        pricingModel: data.pricingModel as import("../generated/prisma/client.js").ServicePricingModel | undefined,
      },
    });
    return this.mapProviderService(service);
  }

  async getProviderSubscription(providerId: string): Promise<StoredProviderSubscription | null> {
    const row = await this.prisma.providerSubscription.findUnique({ where: { providerId } });
    if (!row) return null;
    return {
      id: row.id,
      providerId: row.providerId,
      plan: row.plan as SubscriptionPlanCode,
      activeFrom: row.activeFrom,
      activeTo: row.activeTo ?? undefined,
      zoneCode: row.zoneCode ?? undefined,
    };
  }

  async upsertProviderSubscription(
    providerId: string,
    data: { plan: SubscriptionPlanCode; activeFrom: Date; activeTo?: Date | null; zoneCode?: string | null }
  ): Promise<StoredProviderSubscription> {
    const row = await this.prisma.providerSubscription.upsert({
      where: { providerId },
      create: {
        providerId,
        plan: data.plan,
        activeFrom: data.activeFrom,
        activeTo: data.activeTo ?? null,
        zoneCode: data.zoneCode ?? null,
      },
      update: {
        plan: data.plan,
        activeFrom: data.activeFrom,
        activeTo: data.activeTo ?? null,
        zoneCode: data.zoneCode ?? null,
      },
    });
    return {
      id: row.id,
      providerId: row.providerId,
      plan: row.plan as SubscriptionPlanCode,
      activeFrom: row.activeFrom,
      activeTo: row.activeTo ?? undefined,
      zoneCode: row.zoneCode ?? undefined,
    };
  }

  async getUserBypassStrikes(userId: string): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { bypassStrikeCount: true },
    });
    return user?.bypassStrikeCount ?? 0;
  }

  async incrementUserBypassStrike(userId: string): Promise<{ strikeCount: number; status: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return { strikeCount: 0, status: "ACTIVE" };
    const strikeCount = (user.bypassStrikeCount ?? 0) + 1;
    const status = strikeCount >= 3 ? "FLAGGED" : user.status;
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        bypassStrikeCount: strikeCount,
        ...(status === "FLAGGED" ? { status: "FLAGGED" } : {}),
      },
    });
    return { strikeCount, status: updated.status };
  }

  async findUserPhone(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true },
    });
    return user?.phone ?? null;
  }

  async deleteProviderService(providerId: string, serviceId: string): Promise<boolean> {
    const deleted = await this.prisma.providerService.deleteMany({
      where: { id: serviceId, providerId },
    });
    return deleted.count > 0;
  }

  async createProviderOffer(requestId: string, providerId: string, expiresAt: Date): Promise<StoredProviderOffer> {
    const offer = await this.prisma.providerOffer.create({
      data: { requestId, providerId, expiresAt },
    });
    return this.mapProviderOffer(offer);
  }

  async findPendingOffer(requestId: string, providerId: string): Promise<StoredProviderOffer | null> {
    const offer = await this.prisma.providerOffer.findFirst({
      where: {
        requestId,
        providerId,
        status: "SENT",
        expiresAt: { gt: new Date() },
      },
    });
    return offer ? this.mapProviderOffer(offer) : null;
  }

  async listPendingOffersForProvider(providerId: string): Promise<Array<StoredProviderOffer & { request: StoredRequest }>> {
    const offers = await this.prisma.providerOffer.findMany({
      where: {
        providerId,
        status: "SENT",
        expiresAt: { gt: new Date() },
      },
      include: { request: true },
      orderBy: { sentAt: "desc" },
    });
    return offers.map((offer) => ({
      ...this.mapProviderOffer(offer),
      request: this.mapRequest(offer.request),
    }));
  }

  async updateProviderOffer(offerId: string, status: StoredProviderOffer["status"]): Promise<StoredProviderOffer> {
    const offer = await this.prisma.providerOffer.update({
      where: { id: offerId },
      data: {
        status: status as import("../generated/prisma/client.js").OfferStatus,
        respondedAt: new Date(),
      },
    });
    return this.mapProviderOffer(offer);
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
        phone: data.phone,
      },
      update: { role: "PROVIDER", phone: data.phone },
    });
    const created = await this.prisma.providerProfile.create({
      data: {
        id: data.id,
        userId,
        name: data.name,
        bio: data.bio,
        avatarUrl: data.avatarUrl ?? undefined,
        serviceArea: data.serviceArea,
        passwordHash: data.passwordHash,
        type: data.type as import("../generated/prisma/client.js").ProviderType,
        skills: data.acceptedCategories,
        serviceRadiusKm: data.serviceRadiusKm,
        verificationStatus: data.verificationStatus as import("../generated/prisma/client.js").VerificationStatus,
        workStatus: data.workStatus as import("../generated/prisma/client.js").ProviderWorkStatus,
        ratingAverage: data.ratingAverage,
        available: workStatusToAvailable(data.workStatus),
        latitude: data.latitude,
        longitude: data.longitude,
      },
      include: { user: true },
    });
    await this.syncProviderCatalogLinks(created.id, data.acceptedCategories);
    return this.mapProvider(created);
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
        type: data.type as import("../generated/prisma/client.js").ProviderType | undefined,
        skills: data.acceptedCategories,
        name: data.name,
        bio: data.bio,
        avatarUrl: data.avatarUrl === undefined ? undefined : data.avatarUrl,
        serviceArea: data.serviceArea,
        latitude: data.latitude,
        longitude: data.longitude,
        serviceRadiusKm: data.serviceRadiusKm,
      },
      include: { user: true }
    });
    if (data.acceptedCategories) {
      await this.syncProviderCatalogLinks(id, data.acceptedCategories);
    }
    return this.mapProvider(p);
  }

  private async syncProviderCatalogLinks(providerId: string, jobCodes: string[]): Promise<void> {
    const catalogDb = this.prisma as typeof this.prisma & {
      serviceJobType?: {
        findUnique: (args: unknown) => Promise<{ id: string; verticalId: string } | null>;
      };
      serviceVertical?: {
        findUnique: (args: unknown) => Promise<{ id: string } | null>;
      };
      providerSkill?: {
        deleteMany: (args: unknown) => Promise<unknown>;
        createMany: (args: unknown) => Promise<unknown>;
      };
      providerVertical?: {
        deleteMany: (args: unknown) => Promise<unknown>;
        createMany: (args: unknown) => Promise<unknown>;
      };
    };

    if (!catalogDb.serviceJobType || !catalogDb.providerSkill || !catalogDb.providerVertical) {
      return;
    }

    const jobTypeIds: string[] = [];
    const verticalIds = new Set<string>();

    for (const code of jobCodes) {
      const catalogJob = findCatalogJobType(code);
      if (!catalogJob) continue;
      const row = await catalogDb.serviceJobType.findUnique({
        where: { code: catalogJob.code },
        select: { id: true, verticalId: true },
      }).catch(() => null);
      if (!row) continue;
      jobTypeIds.push(row.id);
      verticalIds.add(row.verticalId);

      const vertical = findCatalogVertical(catalogJob.verticalCode);
      if (vertical && catalogDb.serviceVertical) {
        const verticalRow = await catalogDb.serviceVertical.findUnique({
          where: { code: vertical.code },
          select: { id: true },
        }).catch(() => null);
        if (verticalRow) verticalIds.add(verticalRow.id);
      }
    }

    await catalogDb.providerSkill.deleteMany({ where: { providerId } }).catch(() => undefined);
    await catalogDb.providerVertical.deleteMany({ where: { providerId } }).catch(() => undefined);

    if (jobTypeIds.length > 0) {
      await catalogDb.providerSkill.createMany({
        data: jobTypeIds.map((jobTypeId) => ({ providerId, jobTypeId })),
        skipDuplicates: true,
      }).catch(() => undefined);
    }
    if (verticalIds.size > 0) {
      await catalogDb.providerVertical.createMany({
        data: [...verticalIds].map((verticalId) => ({ providerId, verticalId })),
        skipDuplicates: true,
      }).catch(() => undefined);
    }
  }

  async findReservationByRequestId(requestId: string): Promise<StoredReservation | null> {
    const r = await this.prisma.paymentReservation.findUnique({ where: { requestId } });
    return r ? this.mapReservation(r) : null;
  }

  async createReservation(requestId: string, amount: number): Promise<StoredReservation> {
    const request = await this.prisma.roadsideRequest.findUnique({
      where: { id: requestId },
      select: { providerId: true },
    });
    const r = await this.prisma.paymentReservation.create({
      data: {
        requestId,
        providerId: request?.providerId ?? undefined,
        amount,
        currency: "RSD",
        status: "AUTHORIZED",
        authorizedAt: new Date(),
      }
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
    await this.prisma.user.upsert({
      where: { id: data.fromUserId },
      create: {
        id: data.fromUserId,
        role: "CUSTOMER",
        status: "ACTIVE",
      },
      update: {},
    });

    const existing = await this.prisma.rating.findUnique({
      where: {
        requestId_fromUserId: {
          requestId: data.requestId,
          fromUserId: data.fromUserId,
        },
      },
    });
    if (existing) {
      await this.recalculateProviderRating(existing.toUserId);
      return {
        id: existing.id,
        requestId: existing.requestId,
        fromUserId: existing.fromUserId,
        toUserId: existing.toUserId,
        score: existing.score,
        comment: existing.comment ?? undefined,
      };
    }

    const r = await this.prisma.rating.create({
      data: {
        requestId: data.requestId,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
        score: data.score,
        comment: data.comment?.trim() ? data.comment : null,
      },
    });
    await this.recalculateProviderRating(data.toUserId);
    return {
      id: r.id,
      requestId: r.requestId,
      fromUserId: r.fromUserId,
      toUserId: r.toUserId,
      score: r.score,
      comment: r.comment ?? undefined,
    };
  }

  private async recalculateProviderRating(toUserId: string): Promise<void> {
    const aggregate = await this.prisma.rating.aggregate({
      where: { toUserId },
      _avg: { score: true },
    });
    const average = aggregate._avg.score == null
      ? 0
      : Math.round(Number(aggregate._avg.score) * 10) / 10;
    await this.prisma.providerProfile.updateMany({
      where: { userId: toUserId },
      data: { ratingAverage: average },
    });
  }

  async countRatingsForUser(userId: string): Promise<number> {
    return this.prisma.rating.count({ where: { toUserId: userId } });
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
    scheduledAt?: Date | null;
    proposedQuoteAmount?: { toNumber(): number } | null;
    proposedQuoteReason?: string | null;
    proposedQuoteStatus?: string | null;
    intakePhotos?: unknown;
    intakeAnswers?: unknown;
    contactRevealedAt?: Date | null;
    completionPinHash?: string | null;
    completionPinExpiresAt?: Date | null;
    matchingExpiresAt?: Date | null;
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
      scheduledAt: r.scheduledAt ?? undefined,
      proposedQuoteAmount: r.proposedQuoteAmount?.toNumber(),
      proposedQuoteReason: r.proposedQuoteReason ?? undefined,
      proposedQuoteStatus: (r.proposedQuoteStatus as QuoteProposalStatus | null) ?? "NONE",
      intakePhotos: Array.isArray(r.intakePhotos) ? r.intakePhotos as string[] : undefined,
      intakeAnswers: r.intakeAnswers && typeof r.intakeAnswers === "object" && !Array.isArray(r.intakeAnswers)
        ? r.intakeAnswers as Record<string, string>
        : undefined,
      contactRevealedAt: r.contactRevealedAt ?? undefined,
      completionPinHash: r.completionPinHash ?? undefined,
      completionPinExpiresAt: r.completionPinExpiresAt ?? undefined,
      matchingExpiresAt: r.matchingExpiresAt ?? undefined,
      createdAt: r.createdAt, updatedAt: r.updatedAt
    };
  }

  private mapProvider(p: {
    id: string;
    userId: string;
    type: string;
    verificationStatus: string;
    workStatus?: string;
    name: string;
    bio?: string | null;
    avatarUrl?: string | null;
    serviceArea?: string | null;
    passwordHash?: string | null;
    createdAt: Date;
    skills?: string[];
    ratingAverage: { toNumber(): number };
    serviceRadiusKm: { toNumber(): number };
    available: boolean;
    latitude: { toNumber(): number };
    longitude: { toNumber(): number };
    user: { phone: string | null };
  }): StoredProvider {
    const workStatus = (p.workStatus as ProviderWorkStatus | undefined) ??
      (p.available ? "ONLINE_AVAILABLE" : "OFFLINE");
    const acceptedCategories = Array.isArray(p.skills) ? p.skills : [];
    return {
      id: p.id,
      userId: p.userId,
      name: p.name,
      bio: p.bio ?? undefined,
      avatarUrl: p.avatarUrl ?? null,
      serviceArea: p.serviceArea ?? undefined,
      passwordHash: p.passwordHash ?? undefined,
      createdAt: p.createdAt,
      type: p.type,
      verificationStatus: p.verificationStatus as StoredProvider["verificationStatus"],
      workStatus,
      acceptedCategories,
      ratingAverage: p.ratingAverage.toNumber(),
      latitude: p.latitude.toNumber(),
      longitude: p.longitude.toNumber(),
      serviceRadiusKm: p.serviceRadiusKm.toNumber(),
      available: workStatusToAvailable(workStatus),
      phone: p.user.phone ?? undefined,
    };
  }

  private mapReservation(r: { id: string; requestId: string; amount: { toNumber(): number }; currency: string; status: string; authorizedAt: Date | null; capturedAt: Date | null }): StoredReservation {
    return {
      id: r.id, requestId: r.requestId, amount: r.amount.toNumber(),
      currency: r.currency, status: r.status as ReservationStatus,
      authorizedAt: r.authorizedAt ?? undefined, capturedAt: r.capturedAt ?? undefined
    };
  }

  private mapProviderService(service: {
    id: string;
    providerId: string;
    jobTypeId?: string | null;
    name: string;
    description: string | null;
    priceRsd: { toNumber(): number };
    priceToRsd?: { toNumber(): number } | null;
    pricingModel?: string | null;
    includesNote?: string | null;
    excludesNote?: string | null;
    active: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): StoredProviderService {
    return {
      id: service.id,
      providerId: service.providerId,
      jobTypeId: service.jobTypeId ?? undefined,
      name: service.name,
      description: service.description ?? undefined,
      priceRsd: service.priceRsd.toNumber(),
      priceToRsd: service.priceToRsd?.toNumber(),
      pricingModel: (service.pricingModel as ServicePricingModel | null) ?? "FIXED",
      includesNote: service.includesNote ?? undefined,
      excludesNote: service.excludesNote ?? undefined,
      active: service.active,
      createdAt: service.createdAt,
      updatedAt: service.updatedAt,
    };
  }

  private mapProviderOffer(offer: {
    id: string;
    requestId: string;
    providerId: string;
    status: string;
    expiresAt: Date;
    sentAt: Date;
  }): StoredProviderOffer {
    return {
      id: offer.id,
      requestId: offer.requestId,
      providerId: offer.providerId,
      status: offer.status as StoredProviderOffer["status"],
      expiresAt: offer.expiresAt,
      createdAt: offer.sentAt,
    };
  }
}

// ─── Factory ──────────────────────────────────────────────────────────────────

let _store: IStore | null = null;

export async function getStore(): Promise<IStore> {
  if (_store) return _store;

  const useDatabase =
    process.env.USE_DATABASE === "true" && Boolean(process.env.DATABASE_URL);
  const isProduction = process.env.NODE_ENV === "production";

  if (!useDatabase) {
    if (isProduction) {
      throw new Error("USE_DATABASE=true and DATABASE_URL are required in production.");
    }
    console.warn(
      "[store] Using in-memory store (set USE_DATABASE=true and DATABASE_URL for PostgreSQL)"
    );
    _store = new InMemoryStore();
    return _store;
  }

  try {
    const { prisma } = await import("./database/client.js");
    await prisma.$connect();
    _store = new PrismaStore(prisma);
    console.log("[store] Connected to PostgreSQL (schema krecem)");
    return _store;
  } catch (err) {
    if (isProduction) {
      throw err;
    }
    console.warn("[store] PostgreSQL unavailable, falling back to in-memory store:", (err as Error).message);
    _store = new InMemoryStore();
    return _store;
  }
}

export async function pingStoreDatabase(): Promise<boolean> {
  const useDatabase =
    process.env.USE_DATABASE === "true" && Boolean(process.env.DATABASE_URL);
  if (!useDatabase) {
    return process.env.NODE_ENV !== "production";
  }
  try {
    const store = await getStore();
    return !(store instanceof InMemoryStore);
  } catch {
    return false;
  }
}
