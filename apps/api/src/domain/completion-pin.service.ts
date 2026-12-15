import { createHash, randomInt } from "node:crypto";

const PIN_TTL_MS = 6 * 60 * 60 * 1000;
const revealedPins = new Map<string, string>();

export function rememberCompletionPin(requestId: string, pin: string): void {
  revealedPins.set(requestId, pin);
}

export function peekCompletionPin(requestId: string): string | undefined {
  return revealedPins.get(requestId);
}

export function clearCompletionPin(requestId: string): void {
  revealedPins.delete(requestId);
}

export class InvalidCompletionPinError extends Error {
  constructor() {
    super("Invalid completion PIN");
    this.name = "InvalidCompletionPinError";
  }
}

export class ExpiredCompletionPinError extends Error {
  constructor() {
    super("Completion PIN expired or missing");
    this.name = "ExpiredCompletionPinError";
  }
}

export interface GeneratedCompletionPin {
  pin: string;
  pinHash: string;
  expiresAt: Date;
}

export function hashCompletionPin(requestId: string, pin: string): string {
  return createHash("sha256").update(`${requestId}:${pin}`).digest("hex");
}

export function generateCompletionPin(requestId: string): GeneratedCompletionPin {
  const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return {
    pin,
    pinHash: hashCompletionPin(requestId, pin),
    expiresAt: new Date(Date.now() + PIN_TTL_MS),
  };
}

export function assertValidCompletionPin(
  requestId: string,
  pin: string,
  pinHash: string | undefined,
  expiresAt: Date | undefined
): void {
  if (!pinHash || !expiresAt) {
    throw new ExpiredCompletionPinError();
  }
  if (expiresAt.getTime() < Date.now()) {
    throw new ExpiredCompletionPinError();
  }
  if (hashCompletionPin(requestId, pin.trim()) !== pinHash) {
    throw new InvalidCompletionPinError();
  }
}
