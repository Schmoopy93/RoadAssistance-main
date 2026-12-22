import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { getStore, type StoredProvider } from "../infrastructure/store.js";

const scrypt = promisify(scryptCallback);
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class InvalidProviderCredentialsError extends Error {
  constructor() {
    super("Neispravni telefon ili lozinka.");
    this.name = "InvalidProviderCredentialsError";
  }
}

export class ProviderAlreadyRegisteredError extends Error {
  constructor() {
    super("Provider with this phone number already exists.");
    this.name = "ProviderAlreadyRegisteredError";
  }
}

export class ProviderSessionError extends Error {
  constructor() {
    super("Sesija nije validna. Prijavite se ponovo.");
    this.name = "ProviderSessionError";
  }
}

export async function hashProviderPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64) as Buffer;
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

export async function verifyProviderPassword(
  password: string,
  passwordHash: string
): Promise<boolean> {
  const [algorithm, salt, storedHex] = passwordHash.split(":");
  if (algorithm !== "scrypt" || !salt || !storedHex) return false;
  const derived = await scrypt(password, salt, 64) as Buffer;
  const stored = Buffer.from(storedHex, "hex");
  return stored.length === derived.length && timingSafeEqual(stored, derived);
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface ProviderSession {
  token: string;
  expiresAt: Date;
  provider: StoredProvider;
}

export async function createProviderSession(
  provider: StoredProvider
): Promise<ProviderSession> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const store = await getStore();
  await store.replaceProviderSession(provider.id, hashSessionToken(token), expiresAt);
  return { token, expiresAt, provider };
}

export async function authenticateProvider(
  phone: string,
  password: string
): Promise<ProviderSession> {
  const store = await getStore();
  const provider = await store.findProviderByPhone(phone);
  if (!provider?.passwordHash ||
      !(await verifyProviderPassword(password, provider.passwordHash))) {
    throw new InvalidProviderCredentialsError();
  }
  return createProviderSession(provider);
}

export async function resolveProviderSession(
  cookieHeader?: string,
  bearerToken?: string
): Promise<StoredProvider> {
  const token = cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("provider_session="))
    ?.slice("provider_session=".length)
    || bearerToken;
  if (!token) throw new ProviderSessionError();

  const store = await getStore();
  const provider = await store.findProviderBySessionToken(hashSessionToken(token));
  if (!provider) throw new ProviderSessionError();
  return provider;
}

export async function revokeProviderSession(
  cookieHeader?: string
): Promise<void> {
  const token = cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("provider_session="))
    ?.slice("provider_session=".length);
  if (!token) return;
  const store = await getStore();
  await store.deleteProviderSession(hashSessionToken(token));
}
