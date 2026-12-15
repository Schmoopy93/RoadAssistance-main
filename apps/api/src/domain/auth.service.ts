import { createHash, randomInt, randomUUID } from "node:crypto";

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
  token: string;
  userId: string;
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
const PHONE_OTP_ISSUER = "phone-otp";

function hashOtp(phone: string, code: string): string {
  return createHash("sha256").update(`${phone}:${code}`).digest("hex");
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

class InMemoryAuthRepository {
  private readonly usersById = new Map<string, AuthUser>();
  private readonly userIdByPhone = new Map<string, string>();
  private readonly vehicles = new Map<string, VehicleProfile>();
  private readonly challenges = new Map<string, OtpChallenge>();
  private readonly latestChallengeByPhone = new Map<string, string>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly identities = new Map<string, { userId: string; issuer: string; subject: string }>();

  async sendOtp(phone: string, includeDebugCode: boolean): Promise<OtpSendResult> {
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
      challengeId: challenge.id,
      phone,
      expiresAt: challenge.expiresAt,
      debugCode: includeDebugCode ? code : undefined,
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

    const sessionToken = randomUUID();
    this.sessions.set(sessionToken, {
      token: sessionToken,
      userId,
      createdAt: now,
    });

    return {
      sessionToken,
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
    const session = this.sessions.get(sessionToken);
    if (!session) throw new UnauthorizedSessionError();
    return this.getUser(session.userId);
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

const repository = new InMemoryAuthRepository();

function includeDebugCode(): boolean {
  return process.env.NODE_ENV !== "production";
}

export async function sendOtp(phoneRaw: string): Promise<OtpSendResult> {
  const phone = normalizePhone(phoneRaw);
  return repository.sendOtp(phone, includeDebugCode());
}

export async function verifyOtp(
  phoneRaw: string,
  code: string
): Promise<OtpVerifyResult> {
  const phone = normalizePhone(phoneRaw);
  return repository.verifyOtp(phone, code.trim());
}

export async function getUser(userId: string): Promise<AuthUser> {
  return repository.getUser(userId);
}

export async function resolveSession(sessionToken: string): Promise<AuthUser> {
  return repository.resolveSession(sessionToken);
}

export async function setAccountStatus(
  userId: string,
  status: AccountStatus
): Promise<AuthUser> {
  return repository.setAccountStatus(userId, status);
}

export async function getVehicleProfile(
  userId: string
): Promise<VehicleProfile | null> {
  return repository.getVehicle(userId);
}

export async function upsertVehicleProfile(
  userId: string,
  input: Omit<VehicleProfile, "userId" | "updatedAt">
): Promise<VehicleProfile> {
  return repository.upsertVehicle(userId, input);
}

export async function assertCanCreateCashRequest(userId: string): Promise<AuthUser> {
  const user = await repository.getUser(userId);
  if (user.status === "BANNED_CASH") {
    throw new AccountBlockedError(user.status);
  }
  return user;
}
