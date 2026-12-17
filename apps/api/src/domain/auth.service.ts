import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  createSmsSender,
  isSmsSimulationEnabled,
  SmsNotConfiguredError,
} from "./sms.service.js";

export { SmsNotConfiguredError };

export type AccountStatus = "ACTIVE" | "FLAGGED" | "BANNED_CASH";
export type UserRole = "CUSTOMER" | "PROVIDER" | "OPERATOR" | "ADMIN";
export type FuelType =
  | "PETROL"
  | "DIESEL"
  | "LPG"
  | "CNG"
  | "HYBRID"
  | "ELECTRIC"
  | "OTHER";

export interface AuthUser {
  id: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  phoneVerifiedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface VehicleProfile {
  userId: string;
  make: string;
  model: string;
  fuelType: FuelType;
  licensePlateOptional?: string;
  updatedAt: Date;
}

export interface OtpSendResult {
  challengeId: string;
  phone: string;
  expiresAt: Date;
  debugCode?: string;
}

export interface OtpVerifyResult {
  sessionToken: string;
  expiresAt: Date;
  user: AuthUser;
  vehicle: VehicleProfile | null;
}

interface OtpChallenge {
  id: string;
  phone: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt?: Date;
}

interface SessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  createdAt: Date;
}

export class InvalidPhoneError extends Error {
  constructor(phone: string) {
    super(`Invalid phone number: ${phone}`);
    this.name = "InvalidPhoneError";
  }
}

export class OtpExpiredError extends Error {
  constructor() {
    super("OTP challenge expired or missing");
    this.name = "OtpExpiredError";
  }
}

export class OtpInvalidError extends Error {
  constructor() {
    super("Invalid OTP code");
    this.name = "OtpInvalidError";
  }
}

export class OtpRateLimitError extends Error {
  constructor() {
    super("OTP send rate limit exceeded");
    this.name = "OtpRateLimitError";
  }
}

export class UserNotFoundError extends Error {
  constructor(userId: string) {
    super(`User not found: ${userId}`);
    this.name = "UserNotFoundError";
  }
}

export class AccountBlockedError extends Error {
  constructor(status: AccountStatus) {
    super(`Account cannot create cash requests while status is ${status}`);
    this.name = "AccountBlockedError";
  }
}

export class UnauthorizedSessionError extends Error {
  constructor() {
    super("Invalid or missing session");
    this.name = "UnauthorizedSessionError";
  }
}

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PHONE_OTP_ISSUER = "phone-otp";

function hashOtp(phone: string, code: string): string {
  return createHash("sha256").update(`${phone}:${code}`).digest("hex");
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");

  let normalizedDigits = digits;
  if (normalizedDigits.startsWith("0")) {
    normalizedDigits = `381${normalizedDigits.slice(1)}`;
  } else if (!normalizedDigits.startsWith("381") && hasPlus === false && normalizedDigits.length === 9) {
    normalizedDigits = `381${normalizedDigits}`;
  }

  if (!/^381\d{8,9}$/.test(normalizedDigits)) {
    throw new InvalidPhoneError(raw);
  }

  return `+${normalizedDigits}`;
}

function generateOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function includeDebugCode(): boolean {
  // Simulacija: kod u API odgovoru (umesto pravog SMS-a).
  if (isSmsSimulationEnabled()) return true;
  // Kad se uključi pravi SMS — samo van produkcije:
  // return false; // produkcija + pravi SMS
  return process.env.NODE_ENV !== "production";
}

interface AuthRepository {
  sendOtp(phone: string, includeDebugCode: boolean): Promise<{ result: OtpSendResult; code: string }>;
  verifyOtp(phone: string, code: string): Promise<OtpVerifyResult>;
  getUser(userId: string): Promise<AuthUser>;
  resolveSession(sessionToken: string): Promise<AuthUser>;
  revokeSession(sessionToken: string): Promise<void>;
  setAccountStatus(userId: string, status: AccountStatus): Promise<AuthUser>;
  getVehicle(userId: string): Promise<VehicleProfile | null>;
  upsertVehicle(
    userId: string,
    input: Omit<VehicleProfile, "userId" | "updatedAt">
  ): Promise<VehicleProfile>;
}

class InMemoryAuthRepository implements AuthRepository {
  private readonly usersById = new Map<string, AuthUser>();
  private readonly userIdByPhone = new Map<string, string>();
  private readonly vehicles = new Map<string, VehicleProfile>();
  private readonly challenges = new Map<string, OtpChallenge>();
  private readonly latestChallengeByPhone = new Map<string, string>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly identities = new Map<string, { userId: string; issuer: string; subject: string }>();

  async sendOtp(phone: string, debug: boolean): Promise<{ result: OtpSendResult; code: string }> {
    const existingId = this.latestChallengeByPhone.get(phone);
    if (existingId) {
      const existing = this.challenges.get(existingId);
      if (
        existing &&
        !existing.consumedAt &&
        Date.now() - (existing.expiresAt.getTime() - OTP_TTL_MS) < OTP_RESEND_COOLDOWN_MS
      ) {
        throw new OtpRateLimitError();
      }
    }

    const code = generateOtpCode();
    const challenge: OtpChallenge = {
      id: randomUUID(),
      phone,
      codeHash: hashOtp(phone, code),
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
      attempts: 0,
    };
    this.challenges.set(challenge.id, challenge);
    this.latestChallengeByPhone.set(phone, challenge.id);

    return {
      code,
      result: {
        challengeId: challenge.id,
        phone,
        expiresAt: challenge.expiresAt,
        debugCode: debug ? code : undefined,
      },
    };
  }

  async verifyOtp(phone: string, code: string): Promise<OtpVerifyResult> {
    const challengeId = this.latestChallengeByPhone.get(phone);
    if (!challengeId) throw new OtpExpiredError();
    const challenge = this.challenges.get(challengeId);
    if (!challenge || challenge.consumedAt || challenge.expiresAt.getTime() < Date.now()) {
      throw new OtpExpiredError();
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw new OtpInvalidError();
    }

    challenge.attempts += 1;
    if (challenge.codeHash !== hashOtp(phone, code)) {
      this.challenges.set(challengeId, challenge);
      throw new OtpInvalidError();
    }

    challenge.consumedAt = new Date();
    this.challenges.set(challengeId, challenge);

    const now = new Date();
    let userId = this.userIdByPhone.get(phone);
    let user: AuthUser;

    if (!userId) {
      userId = randomUUID();
      user = {
        id: userId,
        phone,
        role: "CUSTOMER",
        status: "ACTIVE",
        phoneVerifiedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      this.usersById.set(userId, user);
      this.userIdByPhone.set(phone, userId);
      this.identities.set(`${PHONE_OTP_ISSUER}:${phone}`, {
        userId,
        issuer: PHONE_OTP_ISSUER,
        subject: phone,
      });
    } else {
      const existing = this.usersById.get(userId);
      if (!existing) throw new UserNotFoundError(userId);
      user = {
        ...existing,
        phoneVerifiedAt: now,
        updatedAt: now,
      };
      this.usersById.set(userId, user);
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    this.sessions.set(hashSessionToken(sessionToken), {
      tokenHash: hashSessionToken(sessionToken),
      userId,
      expiresAt,
      createdAt: now,
    });

    return {
      sessionToken,
      expiresAt,
      user,
      vehicle: this.vehicles.get(userId) ?? null,
    };
  }

  async getUser(userId: string): Promise<AuthUser> {
    const user = this.usersById.get(userId);
    if (!user) throw new UserNotFoundError(userId);
    return user;
  }

  async resolveSession(sessionToken: string): Promise<AuthUser> {
    const session = this.sessions.get(hashSessionToken(sessionToken));
    if (!session || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedSessionError();
    }
    return this.getUser(session.userId);
  }

  async revokeSession(sessionToken: string): Promise<void> {
    this.sessions.delete(hashSessionToken(sessionToken));
  }

  async setAccountStatus(userId: string, status: AccountStatus): Promise<AuthUser> {
    const user = await this.getUser(userId);
    const updated: AuthUser = { ...user, status, updatedAt: new Date() };
    this.usersById.set(userId, updated);
    return updated;
  }

  async getVehicle(userId: string): Promise<VehicleProfile | null> {
    await this.getUser(userId);
    return this.vehicles.get(userId) ?? null;
  }

  async upsertVehicle(
    userId: string,
    input: Omit<VehicleProfile, "userId" | "updatedAt">
  ): Promise<VehicleProfile> {
    await this.getUser(userId);
    const profile: VehicleProfile = {
      userId,
      make: input.make.trim(),
      model: input.model.trim(),
      fuelType: input.fuelType,
      licensePlateOptional: input.licensePlateOptional?.trim() || undefined,
      updatedAt: new Date(),
    };
    this.vehicles.set(userId, profile);
    return profile;
  }
}

class PrismaAuthRepository implements AuthRepository {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(private readonly prisma: any) {}

  private mapUser(row: {
    id: string;
    phone: string | null;
    role: UserRole;
    status: AccountStatus;
    createdAt: Date;
    updatedAt: Date;
  }): AuthUser {
    return {
      id: row.id,
      phone: row.phone ?? "",
      role: row.role,
      status: row.status,
      phoneVerifiedAt: row.updatedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async sendOtp(phone: string, debug: boolean): Promise<{ result: OtpSendResult; code: string }> {
    const latest = await this.prisma.otpChallenge.findFirst({
      where: { phone, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (
      latest &&
      Date.now() - (latest.expiresAt.getTime() - OTP_TTL_MS) < OTP_RESEND_COOLDOWN_MS
    ) {
      throw new OtpRateLimitError();
    }

    const code = generateOtpCode();
    const challenge = await this.prisma.otpChallenge.create({
      data: {
        phone,
        codeHash: hashOtp(phone, code),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        attempts: 0,
      },
    });

    return {
      code,
      result: {
        challengeId: challenge.id,
        phone,
        expiresAt: challenge.expiresAt,
        debugCode: debug ? code : undefined,
      },
    };
  }

  async verifyOtp(phone: string, code: string): Promise<OtpVerifyResult> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, consumedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!challenge || challenge.expiresAt.getTime() < Date.now()) {
      throw new OtpExpiredError();
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw new OtpInvalidError();
    }

    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: challenge.attempts + 1 },
    });

    if (challenge.codeHash !== hashOtp(phone, code)) {
      throw new OtpInvalidError();
    }

    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });

    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          phone,
          role: "CUSTOMER",
          status: "ACTIVE",
          authIdentities: {
            create: {
              issuer: PHONE_OTP_ISSUER,
              subject: phone,
              status: "VERIFIED",
              verifiedAt: new Date(),
            },
          },
        },
      });
    } else {
      await this.prisma.authIdentity.upsert({
        where: {
          issuer_subject: { issuer: PHONE_OTP_ISSUER, subject: phone },
        },
        create: {
          userId: user.id,
          issuer: PHONE_OTP_ISSUER,
          subject: phone,
          status: "VERIFIED",
          verifiedAt: new Date(),
        },
        update: {
          status: "VERIFIED",
          verifiedAt: new Date(),
        },
      });
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.prisma.customerSession.create({
      data: {
        userId: user.id,
        tokenHash: hashSessionToken(sessionToken),
        expiresAt,
      },
    });

    const vehicleRow = await this.prisma.vehicleProfile.findUnique({ where: { userId: user.id } });
    return {
      sessionToken,
      expiresAt,
      user: this.mapUser(user),
      vehicle: vehicleRow
        ? {
            userId: vehicleRow.userId,
            make: vehicleRow.make,
            model: vehicleRow.model,
            fuelType: vehicleRow.fuelType as FuelType,
            licensePlateOptional: vehicleRow.licensePlateOptional ?? undefined,
            updatedAt: vehicleRow.updatedAt,
          }
        : null,
    };
  }

  async getUser(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UserNotFoundError(userId);
    return this.mapUser(user);
  }

  async resolveSession(sessionToken: string): Promise<AuthUser> {
    const session = await this.prisma.customerSession.findUnique({
      where: { tokenHash: hashSessionToken(sessionToken) },
      include: { user: true },
    });
    if (!session || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedSessionError();
    }
    return this.mapUser(session.user);
  }

  async revokeSession(sessionToken: string): Promise<void> {
    await this.prisma.customerSession.deleteMany({
      where: { tokenHash: hashSessionToken(sessionToken) },
    });
  }

  async setAccountStatus(userId: string, status: AccountStatus): Promise<AuthUser> {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { status },
    });
    return this.mapUser(user);
  }

  async getVehicle(userId: string): Promise<VehicleProfile | null> {
    await this.getUser(userId);
    const vehicleRow = await this.prisma.vehicleProfile.findUnique({ where: { userId } });
    if (!vehicleRow) return null;
    return {
      userId: vehicleRow.userId,
      make: vehicleRow.make,
      model: vehicleRow.model,
      fuelType: vehicleRow.fuelType as FuelType,
      licensePlateOptional: vehicleRow.licensePlateOptional ?? undefined,
      updatedAt: vehicleRow.updatedAt,
    };
  }

  async upsertVehicle(
    userId: string,
    input: Omit<VehicleProfile, "userId" | "updatedAt">
  ): Promise<VehicleProfile> {
    await this.getUser(userId);
    const vehicleRow = await this.prisma.vehicleProfile.upsert({
      where: { userId },
      create: {
        userId,
        make: input.make.trim(),
        model: input.model.trim(),
        fuelType: input.fuelType,
        licensePlateOptional: input.licensePlateOptional?.trim() || null,
      },
      update: {
        make: input.make.trim(),
        model: input.model.trim(),
        fuelType: input.fuelType,
        licensePlateOptional: input.licensePlateOptional?.trim() || null,
      },
    });
    return {
      userId: vehicleRow.userId,
      make: vehicleRow.make,
      model: vehicleRow.model,
      fuelType: vehicleRow.fuelType as FuelType,
      licensePlateOptional: vehicleRow.licensePlateOptional ?? undefined,
      updatedAt: vehicleRow.updatedAt,
    };
  }
}

const memoryRepository = new InMemoryAuthRepository();
let repositoryPromise: Promise<AuthRepository> | null = null;

async function getRepository(): Promise<AuthRepository> {
  if (!repositoryPromise) {
    repositoryPromise = (async () => {
      const useDatabase =
        process.env.USE_DATABASE === "true" && Boolean(process.env.DATABASE_URL);
      if (!useDatabase) return memoryRepository;
      try {
        const { PrismaPg } = await import("@prisma/adapter-pg");
        const { PrismaClient } = await import("../generated/prisma/client.js");
        const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
        const prisma = new PrismaClient({ adapter });
        await prisma.$connect();
        return new PrismaAuthRepository(prisma);
      } catch (error) {
        if (process.env.NODE_ENV === "production") throw error;
        console.warn("[auth] PostgreSQL unavailable, using in-memory auth:", (error as Error).message);
        return memoryRepository;
      }
    })();
  }
  return repositoryPromise;
}

export async function sendOtp(phoneRaw: string): Promise<OtpSendResult> {
  const phone = normalizePhone(phoneRaw);
  const repo = await getRepository();
  const { result, code } = await repo.sendOtp(phone, includeDebugCode());
  try {
    const sms = createSmsSender();
    await sms.sendOtp(phone, code);
  } catch (error) {
    if (error instanceof SmsNotConfiguredError) throw error;
    throw error;
  }
  return result;
}

export async function verifyOtp(
  phoneRaw: string,
  code: string
): Promise<OtpVerifyResult> {
  const phone = normalizePhone(phoneRaw);
  const repo = await getRepository();
  return repo.verifyOtp(phone, code.trim());
}

export async function getUser(userId: string): Promise<AuthUser> {
  return (await getRepository()).getUser(userId);
}

export async function resolveSession(sessionToken: string): Promise<AuthUser> {
  return (await getRepository()).resolveSession(sessionToken);
}

export async function revokeSession(sessionToken: string): Promise<void> {
  return (await getRepository()).revokeSession(sessionToken);
}

export async function setAccountStatus(
  userId: string,
  status: AccountStatus
): Promise<AuthUser> {
  return (await getRepository()).setAccountStatus(userId, status);
}

export async function getVehicleProfile(
  userId: string
): Promise<VehicleProfile | null> {
  return (await getRepository()).getVehicle(userId);
}

export async function upsertVehicleProfile(
  userId: string,
  input: Omit<VehicleProfile, "userId" | "updatedAt">
): Promise<VehicleProfile> {
  return (await getRepository()).upsertVehicle(userId, input);
}

export async function assertCanCreateCashRequest(userId: string): Promise<AuthUser> {
  const user = await (await getRepository()).getUser(userId);
  if (user.status === "BANNED_CASH") {
    throw new AccountBlockedError(user.status);
  }
  return user;
}
