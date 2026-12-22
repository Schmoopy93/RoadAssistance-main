import { getStore, type SubscriptionPlanCode } from "../infrastructure/store.js";
import { catalogUsesDatabase } from "./catalog.service.js";

const memoryAcceptances = new Map<string, { providerId: string; acceptedAt: Date }>();
const acceptanceLocks = new Map<string, Promise<void>>();

export const FREE_PLAN_MONTHLY_LIMIT = 10;

export async function getActiveSubscriptionPlan(providerId: string): Promise<SubscriptionPlanCode> {
  const store = await getStore();
  const subscription = await store.getProviderSubscription(providerId);
  if (!subscription) return "FREE_CREDITS";
  if (subscription.activeTo && subscription.activeTo.getTime() <= Date.now()) return "FREE_CREDITS";
  return subscription.plan;
}

export function planHasCommission(plan: SubscriptionPlanCode): boolean {
  return plan === "FREE_CREDITS";
}

export async function providerHasCommission(providerId: string): Promise<boolean> {
  return planHasCommission(await getActiveSubscriptionPlan(providerId));
}

function monthStart(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Belgrade",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const guess = new Date(Date.UTC(year, month - 1, 1));
  const localHour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Belgrade",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(guess)
  );
  return new Date(guess.getTime() - localHour * 60 * 60 * 1000);
}

async function loadAcceptanceTimes(providerId: string): Promise<Map<string, Date> | null> {
  if (!catalogUsesDatabase()) {
    const times = new Map<string, Date>();
    for (const [requestId, record] of memoryAcceptances) {
      if (record.providerId === providerId) times.set(requestId, record.acceptedAt);
    }
    return times;
  }
  const { prisma } = await import("../infrastructure/database/client.js");
  const assignments = await prisma.assignment.findMany({
    where: { providerId },
    select: { requestId: true, acceptedAt: true },
  });
  return new Map(assignments.map((assignment) => [assignment.requestId, assignment.acceptedAt]));
}

export async function recordRequestAcceptance(providerId: string, requestId: string): Promise<void> {
  memoryAcceptances.set(requestId, { providerId, acceptedAt: new Date() });
}

async function withDatabaseAcceptanceLock<T>(providerId: string, action: () => Promise<T>): Promise<T> {
  if (!catalogUsesDatabase()) return action();
  const { prisma } = await import("../infrastructure/database/client.js");
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`acceptance:${providerId}`}))`;
      return action();
    },
    { maxWait: 15_000, timeout: 60_000 }
  );
}

export async function withProviderAcceptanceLock<T>(providerId: string, action: () => Promise<T>): Promise<T> {
  const previous = acceptanceLocks.get(providerId) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(() => current);
  acceptanceLocks.set(providerId, queued);
  await previous;
  try {
    return await withDatabaseAcceptanceLock(providerId, action);
  } finally {
    release();
    if (acceptanceLocks.get(providerId) === queued) acceptanceLocks.delete(providerId);
  }
}

export async function countAcceptedJobsThisMonth(providerId: string): Promise<number> {
  const start = monthStart().getTime();
  const acceptedAt = await loadAcceptanceTimes(providerId);
  if (catalogUsesDatabase() && acceptedAt) {
    return [...acceptedAt.values()].filter((time) => time.getTime() >= start).length;
  }

  const store = await getStore();
  const requests = (await store.listRequestsForProvider(providerId)).filter((request) => request.status !== "MATCHING");
  return requests.filter((request) => {
    const recorded = acceptedAt?.get(request.id);
    if (recorded) return recorded.getTime() >= start;
    if (request.status === "CANCELLED") return false;
    return request.createdAt.getTime() >= start;
  }).length;
}

export async function getMonthlyRequestAllowance(providerId: string) {
  const plan = await getActiveSubscriptionPlan(providerId);
  const acceptedThisMonth = await countAcceptedJobsThisMonth(providerId);
  const limit = plan === "FREE_CREDITS" ? FREE_PLAN_MONTHLY_LIMIT : null;
  return {
    plan,
    acceptedThisMonth,
    limit,
    reached: limit !== null && acceptedThisMonth >= limit,
  };
}

export class MonthlyRequestLimitError extends Error {
  constructor() {
    super(`Besplatni plan dozvoljava do ${FREE_PLAN_MONTHLY_LIMIT} prihvaćenih poslova mesečno. Izaberite PRO ili Zone partner za neograničeno primanje zahteva.`);
    this.name = "MonthlyRequestLimitError";
  }
}

export async function assertMonthlyRequestAllowance(providerId: string): Promise<void> {
  const allowance = await getMonthlyRequestAllowance(providerId);
  if (allowance.reached) throw new MonthlyRequestLimitError();
}
