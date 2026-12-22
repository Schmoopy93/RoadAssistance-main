import { randomUUID } from "node:crypto";
import { providerHasCommission } from "./subscription-plan.service.js";

export type LedgerEntryType =
  | "TOPUP"
  | "WELCOME_BONUS"
  | "RESERVE"
  | "CAPTURE"
  | "REFUND"
  | "PENALTY";

export interface WalletSnapshot {
  providerId: string;
  availableCredits: number;
  reservedCredits: number;
}

export interface LedgerEntry {
  id: string;
  walletId: string;
  entryType: LedgerEntryType;
  amountRsd: number;
  balanceAfterAvailable: number;
  balanceAfterReserved: number;
  requestId?: string;
  idempotencyKey: string;
  note?: string;
  createdAt: Date;
}

export interface WalletMutation {
  entryType: LedgerEntryType;
  amountRsd: number;
  availableCredits: number;
  reservedCredits: number;
  requestId?: string;
  note?: string;
}

export interface WalletRepository {
  execute(
    providerId: string,
    idempotencyKey: string,
    mutation: (wallet: WalletSnapshot) => WalletMutation
  ): Promise<WalletSnapshot>;
  getSnapshot(providerId: string): Promise<WalletSnapshot>;
  getLedger(providerId: string): Promise<LedgerEntry[]>;
}

const COMMISSION_RATE = 0.15;
const MIN_COMMISSION_RSD = 200;
export const WELCOME_BONUS_RSD = 1000;
const PENALTY_RSD = 500;

export function commissionFor(quoteAmountRsd: number): number {
  if (!Number.isFinite(quoteAmountRsd) || quoteAmountRsd <= 0) {
    throw new InvalidWalletAmountError(quoteAmountRsd);
  }
  return Math.max(
    MIN_COMMISSION_RSD,
    Math.round(quoteAmountRsd * COMMISSION_RATE)
  );
}

class InMemoryWalletRepository implements WalletRepository {
  private readonly wallets = new Map<
    string,
    WalletSnapshot & { walletId: string }
  >();
  private readonly ledger = new Map<string, LedgerEntry>();
  private readonly locks = new Map<string, Promise<void>>();

  async execute(
    providerId: string,
    idempotencyKey: string,
    mutation: (wallet: WalletSnapshot) => WalletMutation
  ): Promise<WalletSnapshot> {
    return this.withLock(providerId, async () => {
      const existing = [...this.ledger.values()].find(
        (entry) => entry.idempotencyKey === idempotencyKey
      );
      if (existing) {
        const wallet = this.wallets.get(providerId);
        if (!wallet || existing.walletId !== wallet.walletId) {
          throw new IdempotencyConflictError(idempotencyKey);
        }
        return this.snapshot(providerId);
      }

      const wallet = this.getOrCreate(providerId);
      const next = mutation(this.snapshot(providerId));
      const updated: WalletSnapshot & { walletId: string } = {
        ...wallet,
        availableCredits: next.availableCredits,
        reservedCredits: next.reservedCredits,
      };
      this.wallets.set(providerId, updated);
      this.ledger.set(randomUUID(), {
        id: randomUUID(),
        walletId: wallet.walletId,
        entryType: next.entryType,
        amountRsd: next.amountRsd,
        balanceAfterAvailable: next.availableCredits,
        balanceAfterReserved: next.reservedCredits,
        requestId: next.requestId,
        idempotencyKey,
        note: next.note,
        createdAt: new Date(),
      });
      return this.snapshot(providerId);
    });
  }

  async getSnapshot(providerId: string): Promise<WalletSnapshot> {
    return this.snapshot(providerId);
  }

  async getLedger(providerId: string): Promise<LedgerEntry[]> {
    const wallet = this.wallets.get(providerId);
    if (!wallet) return [];
    return [...this.ledger.values()]
      .filter((entry) => entry.walletId === wallet.walletId)
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime());
  }

  private getOrCreate(providerId: string): WalletSnapshot & { walletId: string } {
    const existing = this.wallets.get(providerId);
    if (existing) return existing;
    const wallet = {
      walletId: randomUUID(),
      providerId,
      availableCredits: 0,
      reservedCredits: 0,
    };
    this.wallets.set(providerId, wallet);
    return wallet;
  }

  private snapshot(providerId: string): WalletSnapshot {
    const wallet = this.wallets.get(providerId);
    return {
      providerId,
      availableCredits: wallet?.availableCredits ?? 0,
      reservedCredits: wallet?.reservedCredits ?? 0,
    };
  }

  private async withLock<T>(
    providerId: string,
    operation: () => Promise<T>
  ): Promise<T> {
    const previous = this.locks.get(providerId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queue = previous.then(() => current);
    this.locks.set(providerId, queue);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.locks.get(providerId) === queue) {
        this.locks.delete(providerId);
      }
    }
  }
}

class PrismaWalletRepository implements WalletRepository {
  constructor(
    private readonly prisma: import("../generated/prisma/client.js").PrismaClient
  ) {}

  async execute(
    providerId: string,
    idempotencyKey: string,
    mutation: (wallet: WalletSnapshot) => WalletMutation
  ): Promise<WalletSnapshot> {
    return this.prisma.$transaction(async (tx) => {
      await tx.providerWallet.upsert({
        where: { providerId },
        create: { providerId },
        update: {},
      });

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          providerId: string;
          availableCredits: unknown;
          reservedCredits: unknown;
        }>
      >`
        SELECT "id", "providerId", "availableCredits", "reservedCredits"
        FROM krecem."provider_wallets"
        WHERE "providerId" = ${providerId}::uuid
        FOR UPDATE
      `;

      const existing = await tx.walletLedger.findUnique({
        where: { idempotencyKey },
        include: { wallet: true },
      });
      if (existing) {
        if (existing.wallet.providerId !== providerId) {
          throw new IdempotencyConflictError(idempotencyKey);
        }
        return {
          providerId,
          availableCredits: existing.wallet.availableCredits.toNumber(),
          reservedCredits: existing.wallet.reservedCredits.toNumber(),
        };
      }

      const row = locked[0];
      if (!row) throw new WalletNotFoundError(providerId);

      const current = {
        providerId,
        availableCredits: Number(row.availableCredits),
        reservedCredits: Number(row.reservedCredits),
      };
      const next = mutation(current);

      await tx.providerWallet.update({
        where: { id: row.id },
        data: {
          availableCredits: next.availableCredits,
          reservedCredits: next.reservedCredits,
        },
      });
      await tx.walletLedger.create({
        data: {
          walletId: row.id,
          entryType: next.entryType,
          amountRsd: next.amountRsd,
          balanceAfterAvailable: next.availableCredits,
          balanceAfterReserved: next.reservedCredits,
          requestId: next.requestId,
          idempotencyKey,
          note: next.note,
        },
      });

      return {
        providerId,
        availableCredits: next.availableCredits,
        reservedCredits: next.reservedCredits,
      };
    });
  }

  async getSnapshot(providerId: string): Promise<WalletSnapshot> {
    const wallet = await this.prisma.providerWallet.findUnique({
      where: { providerId },
    });
    return {
      providerId,
      availableCredits: wallet?.availableCredits.toNumber() ?? 0,
      reservedCredits: wallet?.reservedCredits.toNumber() ?? 0,
    };
  }

  async getLedger(providerId: string): Promise<LedgerEntry[]> {
    const entries = await this.prisma.walletLedger.findMany({
      where: { wallet: { providerId } },
      orderBy: { createdAt: "asc" },
    });
    return entries.map((entry) => ({
      id: entry.id,
      walletId: entry.walletId,
      entryType: entry.entryType,
      amountRsd: entry.amountRsd.toNumber(),
      balanceAfterAvailable: entry.balanceAfterAvailable.toNumber(),
      balanceAfterReserved: entry.balanceAfterReserved.toNumber(),
      requestId: entry.requestId ?? undefined,
      idempotencyKey: entry.idempotencyKey,
      note: entry.note ?? undefined,
      createdAt: entry.createdAt,
    }));
  }
}

let repository: WalletRepository | undefined;

async function getRepository(): Promise<WalletRepository> {
  if (repository) return repository;
  const useDatabase =
    process.env.USE_DATABASE === "true" && Boolean(process.env.DATABASE_URL);
  if (!useDatabase) {
    repository = new InMemoryWalletRepository();
    return repository;
  }

  try {
    const { prisma } = await import("../infrastructure/database/client.js");
    await prisma.$connect();
    repository = new PrismaWalletRepository(prisma);
  } catch (error) {
    console.warn(
      "[wallet] PostgreSQL unavailable, falling back to in-memory wallet:",
      (error as Error).message
    );
    repository = new InMemoryWalletRepository();
  }
  return repository;
}

export async function topup(
  providerId: string,
  amountRsd: number,
  idempotencyKey: string,
  note?: string
): Promise<WalletSnapshot> {
  assertPositive(amountRsd, "topup");
  const store = await getRepository();
  return store.execute(providerId, idempotencyKey, (wallet) => ({
    entryType: "TOPUP",
    amountRsd,
    availableCredits: wallet.availableCredits + amountRsd,
    reservedCredits: wallet.reservedCredits,
    note,
  }));
}

export async function grantWelcomeBonus(
  providerId: string
): Promise<WalletSnapshot> {
  const store = await getRepository();
  return store.execute(
    providerId,
    `welcome:${providerId}`,
    (wallet) => ({
      entryType: "WELCOME_BONUS",
      amountRsd: WELCOME_BONUS_RSD,
      availableCredits: wallet.availableCredits + WELCOME_BONUS_RSD,
      reservedCredits: wallet.reservedCredits,
      note: "Welcome bonus for new verified provider",
    })
  );
}

export async function reserve(
  providerId: string,
  requestId: string,
  quoteAmountRsd: number
): Promise<WalletSnapshot> {
  const store = await getRepository();
  if (!(await providerHasCommission(providerId))) {
    return store.getSnapshot(providerId);
  }
  const commission = commissionFor(quoteAmountRsd);
  return store.execute(providerId, `reserve:${requestId}`, (wallet) => {
    if (wallet.availableCredits < commission) {
      throw new InsufficientCreditsError(
        providerId,
        commission,
        wallet.availableCredits
      );
    }
    return {
      entryType: "RESERVE",
      amountRsd: -commission,
      availableCredits: wallet.availableCredits - commission,
      reservedCredits: wallet.reservedCredits + commission,
      requestId,
      note: `Rezervacija kredita za zahtev ${requestId}`,
    };
  });
}

async function reservedForRequest(providerId: string, requestId: string): Promise<number> {
  const entries = await getLedgerForProvider(providerId);
  const related = entries.filter((entry) => entry.requestId === requestId);
  const reserved = related
    .filter((entry) => entry.entryType === "RESERVE")
    .reduce((sum, entry) => sum - entry.amountRsd, 0);
  const released = related
    .filter((entry) => entry.entryType === "CAPTURE" || entry.entryType === "REFUND")
    .reduce((sum, entry) => sum + Math.abs(entry.amountRsd), 0);
  return Math.max(0, reserved - released);
}

export async function capture(
  providerId: string,
  requestId: string,
  quoteAmountRsd: number
): Promise<WalletSnapshot> {
  const store = await getRepository();
  const reserved = await reservedForRequest(providerId, requestId);
  if (!(await providerHasCommission(providerId))) {
    if (reserved === 0) return store.getSnapshot(providerId);
    return store.execute(providerId, `refund:${requestId}:plan`, (wallet) => ({
      entryType: "REFUND",
      amountRsd: reserved,
      availableCredits: wallet.availableCredits + reserved,
      reservedCredits: Math.max(0, wallet.reservedCredits - reserved),
      requestId,
      note: `Povraćaj rezervacije jer plaćeni plan nema proviziju za zahtev ${requestId}`,
    }));
  }

  if (reserved > 0) {
    return store.execute(providerId, `capture:${requestId}`, (wallet) => {
      if (wallet.reservedCredits < reserved) {
        throw new InvalidWalletStateError(
          `Cannot capture ${reserved} RSD; only ${wallet.reservedCredits} RSD is reserved`
        );
      }
      return {
        entryType: "CAPTURE",
        amountRsd: -reserved,
        availableCredits: wallet.availableCredits,
        reservedCredits: wallet.reservedCredits - reserved,
        requestId,
        note: `Provizija skinuta po završetku zahteva ${requestId}`,
      };
    });
  }

  const entries = await getLedgerForProvider(providerId);
  const settled = entries.some(
    (entry) =>
      entry.requestId === requestId &&
      (entry.entryType === "CAPTURE" || entry.entryType === "REFUND" || entry.entryType === "RESERVE")
  );
  if (settled) return store.getSnapshot(providerId);

  const commission = commissionFor(quoteAmountRsd);
  return store.execute(providerId, `capture:${requestId}`, (wallet) => {
    if (wallet.availableCredits < commission) {
      throw new InsufficientCreditsError(providerId, commission, wallet.availableCredits);
    }
    return {
      entryType: "CAPTURE",
      amountRsd: -commission,
      availableCredits: wallet.availableCredits - commission,
      reservedCredits: wallet.reservedCredits,
      requestId,
      note: `Provizija skinuta po završetku zahteva ${requestId} na besplatnom planu`,
    };
  });
}

export async function refund(
  providerId: string,
  requestId: string,
  quoteAmountRsd: number
): Promise<WalletSnapshot> {
  const store = await getRepository();
  const commission = await reservedForRequest(providerId, requestId);
  if (commission === 0) {
    return store.getSnapshot(providerId);
  }
  return store.execute(providerId, `refund:${requestId}`, (wallet) => {
    if (wallet.reservedCredits < commission) {
      throw new InvalidWalletStateError(
        `Cannot refund ${commission} RSD; only ${wallet.reservedCredits} RSD is reserved`
      );
    }
    return {
      entryType: "REFUND",
      amountRsd: commission,
      availableCredits: wallet.availableCredits + commission,
      reservedCredits: wallet.reservedCredits - commission,
      requestId,
      note: `Povraćaj rezervacije za zahtev ${requestId}`,
    };
  });
}

export async function topUpReserve(
  providerId: string,
  requestId: string,
  previousQuoteAmountRsd: number,
  nextQuoteAmountRsd: number
): Promise<WalletSnapshot> {
  if (!(await providerHasCommission(providerId))) {
    return getWalletSnapshot(providerId);
  }
  const previous = commissionFor(previousQuoteAmountRsd);
  const next = commissionFor(nextQuoteAmountRsd);
  const delta = next - previous;
  if (delta <= 0) {
    return getWalletSnapshot(providerId);
  }
  const store = await getRepository();
  return store.execute(providerId, `reserve-topup:${requestId}:${next}`, (wallet) => {
    if (wallet.availableCredits < delta) {
      throw new InsufficientCreditsError(providerId, delta, wallet.availableCredits);
    }
    return {
      entryType: "RESERVE",
      amountRsd: -delta,
      availableCredits: wallet.availableCredits - delta,
      reservedCredits: wallet.reservedCredits + delta,
      requestId,
      note: `Dodatna rezervacija zbog doplate (${previousQuoteAmountRsd}→${nextQuoteAmountRsd} RSD)`,
    };
  });
}

export async function penalty(
  providerId: string,
  requestId: string,
  note = "Unjustified cancellation after acceptance"
): Promise<WalletSnapshot> {
  const store = await getRepository();
  return store.execute(providerId, `penalty:${requestId}`, (wallet) => {
    if (wallet.availableCredits < PENALTY_RSD) {
      throw new InsufficientCreditsError(
        providerId,
        PENALTY_RSD,
        wallet.availableCredits
      );
    }
    return {
      entryType: "PENALTY",
      amountRsd: -PENALTY_RSD,
      availableCredits: wallet.availableCredits - PENALTY_RSD,
      reservedCredits: wallet.reservedCredits,
      requestId,
      note,
    };
  });
}

export async function getWalletSnapshot(
  providerId: string
): Promise<WalletSnapshot> {
  return (await getRepository()).getSnapshot(providerId);
}

export async function getLedgerForProvider(
  providerId: string
): Promise<LedgerEntry[]> {
  return (await getRepository()).getLedger(providerId);
}

function assertPositive(amount: number, operation: string): void {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new InvalidWalletAmountError(amount, operation);
  }
}

export class InsufficientCreditsError extends Error {
  readonly providerId: string;
  readonly required: number;
  readonly available: number;

  constructor(providerId: string, required: number, available: number) {
    super(
      `Nemate dovoljno kredita za ovu akciju. Potrebno ${required.toLocaleString("sr-Latn-RS")} RSD, dostupno ${available.toLocaleString("sr-Latn-RS")} RSD. Dopunite novčanik.`
    );
    this.name = "InsufficientCreditsError";
    this.providerId = providerId;
    this.required = required;
    this.available = available;
  }
}

export function isInsufficientCreditsError(error: unknown): error is InsufficientCreditsError {
  return (
    error instanceof InsufficientCreditsError
    || (typeof error === "object"
      && error !== null
      && (error as { name?: string }).name === "InsufficientCreditsError")
  );
}

export class InvalidWalletStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidWalletStateError";
  }
}

export class InvalidWalletAmountError extends Error {
  constructor(amount: number, operation = "wallet operation") {
    super(`${operation} amount must be a positive finite number: ${amount}`);
    this.name = "InvalidWalletAmountError";
  }
}

export class WalletNotFoundError extends Error {
  constructor(providerId: string) {
    super(`Wallet for provider ${providerId} not found`);
    this.name = "WalletNotFoundError";
  }
}

export class IdempotencyConflictError extends Error {
  constructor(idempotencyKey: string) {
    super(`Idempotency key ${idempotencyKey} belongs to a different wallet`);
    this.name = "IdempotencyConflictError";
  }
}
