import test from "node:test";
import assert from "node:assert/strict";
import {
  AccountBlockedError,
  InvalidPhoneError,
  OtpInvalidError,
  assertCanCreateCashRequest,
  normalizePhone,
  sendOtp,
  setAccountStatus,
  upsertVehicleProfile,
  verifyOtp,
} from "../src/domain/auth.service.js";
import {
  InvalidCompletionPinError,
  assertValidCompletionPin,
  generateCompletionPin,
} from "../src/domain/completion-pin.service.js";
import {
  InvalidProviderStatusTransitionError,
  ProviderNotAvailableError,
  ProviderNotVerifiedError,
  assertCanAcceptRequest,
  canAcceptCategory,
  defaultCategoriesForType,
  isDispatchable,
  transitionWorkStatus,
} from "../src/domain/provider-fleet.service.js";
import {
  InvalidTransitionError,
  transition,
} from "../src/domain/request-state-machine.js";
import {
  capture,
  commissionFor,
  getLedgerForProvider,
  getWalletSnapshot,
  grantWelcomeBonus,
  IdempotencyConflictError,
  refund,
  reserve,
  topup,
} from "../src/domain/wallet.service.js";
import {
  isAutoDispatchEnabled,
  pickNearestEligibleProvider,
} from "../src/domain/auto-dispatch.service.js";
import type { StoredProvider, StoredRequest } from "../src/infrastructure/store.js";
import {
  calculatePrice,
  ProviderTierNotAllowedError,
  UnknownInterventionCodeError,
} from "@krecem/shared";

test("auth-user normalizes phone, verifies OTP and stores vehicle profile", async () => {
  assert.equal(normalizePhone("0641234567"), "+381641234567");
  assert.throws(() => normalizePhone("123"), InvalidPhoneError);

  const send = await sendOtp("0641234567");
  assert.ok(send.challengeId);
  assert.equal(send.phone, "+381641234567");
  assert.ok(send.debugCode);

  await assert.rejects(
    () => verifyOtp("0641234567", "000000"),
    OtpInvalidError
  );

  const verified = await verifyOtp("0641234567", send.debugCode!);
  assert.equal(verified.user.phone, "+381641234567");
  assert.equal(verified.user.status, "ACTIVE");
  assert.ok(verified.sessionToken);

  const vehicle = await upsertVehicleProfile(verified.user.id, {
    make: "VW",
    model: "Golf",
    fuelType: "DIESEL",
    licensePlateOptional: "BG-123-AB",
  });
  assert.equal(vehicle.make, "VW");
  assert.equal(vehicle.model, "Golf");

  await setAccountStatus(verified.user.id, "BANNED_CASH");
  await assert.rejects(
    () => assertCanCreateCashRequest(verified.user.id),
    AccountBlockedError
  );
});

test("provider fleet enforces verification, presence and category rules", () => {
  const helperCategories = defaultCategoriesForType("ROADSIDE_HELPER");
  assert.ok(helperCategories.includes("JUMP_START"));
  assert.equal(helperCategories.includes("TOW_OTHER"), false);

  const provider = {
    id: "p1",
    type: "ROADSIDE_HELPER",
    verificationStatus: "VERIFIED" as const,
    workStatus: "ONLINE_AVAILABLE" as const,
    acceptedCategories: helperCategories,
  };
  assert.equal(isDispatchable(provider), true);
  assert.equal(canAcceptCategory(provider, "flat tire"), true);
  assert.equal(canAcceptCategory(provider, "TOW_OTHER"), false);

  assert.equal(transitionWorkStatus("ONLINE_AVAILABLE", "OFFLINE", "manual"), "OFFLINE");
  assert.throws(
    () => transitionWorkStatus("EN_ROUTE", "OFFLINE", "manual"),
    InvalidProviderStatusTransitionError
  );

  assert.throws(
    () =>
      assertCanAcceptRequest(
        { ...provider, verificationStatus: "PENDING" },
        "JUMP_START"
      ),
    ProviderNotVerifiedError
  );
  assert.throws(
    () =>
      assertCanAcceptRequest(
        { ...provider, workStatus: "OFFLINE" },
        "JUMP_START"
      ),
    ProviderNotAvailableError
  );
});

test("auto-dispatch is disabled in production unless explicitly enabled", () => {
  const previousEnv = process.env.NODE_ENV;
  const previousFlag = process.env.AUTO_DISPATCH;
  try {
    process.env.NODE_ENV = "production";
    delete process.env.AUTO_DISPATCH;
    assert.equal(isAutoDispatchEnabled(), false);
    process.env.AUTO_DISPATCH = "true";
    assert.equal(isAutoDispatchEnabled(), true);
  } finally {
    process.env.NODE_ENV = previousEnv;
    if (previousFlag === undefined) delete process.env.AUTO_DISPATCH;
    else process.env.AUTO_DISPATCH = previousFlag;
  }
});

test("auto-dispatch selects the newest registered helper when locations are tied", () => {
  const request = {
    latitude: 44.8176,
    longitude: 20.4633,
  } as StoredRequest;
  const baseProvider = {
    userId: "user",
    type: "ROADSIDE_HELPER",
    verificationStatus: "VERIFIED",
    workStatus: "ONLINE_AVAILABLE",
    acceptedCategories: ["JUMP_START"],
    ratingAverage: 5,
    latitude: 44.8176,
    longitude: 20.4633,
    serviceRadiusKm: 15,
    available: true,
  } as StoredProvider;

  const selected = pickNearestEligibleProvider(request, [
    {
      ...baseProvider,
      id: "seed-provider",
      name: "Seed provider",
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      ...baseProvider,
      id: "registered-provider",
      name: "Registered provider",
      createdAt: new Date("2026-12-15T18:00:00Z"),
    },
  ]);

  assert.equal(selected?.id, "registered-provider");
});

test("completion PIN is hashed and validated", () => {
  const requestId = "request-pin-test";
  const generated = generateCompletionPin(requestId);
  assert.equal(generated.pin.length, 6);
  assertValidCompletionPin(
    requestId,
    generated.pin,
    generated.pinHash,
    generated.expiresAt
  );
  assert.throws(
    () =>
      assertValidCompletionPin(
        requestId,
        "000000",
        generated.pinHash,
        generated.expiresAt
      ),
    InvalidCompletionPinError
  );
});

test("assistance request lifecycle accepts only valid transitions", () => {
  assert.deepEqual(transition("CREATED", "MATCHING_STARTED"), {
    newStatus: "MATCHING",
    applyProviderPenalty: false,
    refundProviderCredits: false,
    captureProviderCredits: false,
  });
  assert.equal(
    transition("ASSIGNED", "CANCELLED_BY_PROVIDER").applyProviderPenalty,
    true
  );
  assert.deepEqual(transition("ASSIGNED", "CANCELLED_BY_CUSTOMER"), {
    newStatus: "CANCELLED",
    applyProviderPenalty: false,
    refundProviderCredits: false,
    captureProviderCredits: true,
  });
  assert.throws(
    () => transition("EN_ROUTE", "CANCELLED_BY_CUSTOMER"),
    InvalidTransitionError
  );
  assert.throws(
    () => transition("ON_SITE", "CANCELLED_BY_CUSTOMER"),
    InvalidTransitionError
  );
  assert.throws(
    () => transition("COMPLETED", "PROVIDER_EN_ROUTE"),
    InvalidTransitionError
  );
});

test("fixed pricing applies tier, zone and night modifiers", () => {
  const night = calculatePrice(
    "JUMP_START",
    "MOTORWAY",
    "P2P_HELPER",
    new Date("2026-12-15T23:30:00")
  );
  assert.equal(night.baseFeeRsd, 1500);
  assert.equal(night.zoneMultiplier, 1.5);
  assert.equal(night.nightMultiplier, 1.25);
  assert.equal(night.totalRsd, 2813);
  assert.throws(
    () => calculatePrice("LOCKOUT", "URBAN", "P2P_HELPER"),
    ProviderTierNotAllowedError
  );
  assert.throws(
    () => calculatePrice("UNKNOWN", "URBAN"),
    UnknownInterventionCodeError
  );
});

test("wallet ledger is transactional, idempotent and balances reserve/capture/refund", async () => {
  const providerId = `provider-${crypto.randomUUID()}`;
  await grantWelcomeBonus(providerId);
  const topupKey = `topup:${crypto.randomUUID()}`;
  await topup(providerId, 500, topupKey);

  await reserve(providerId, "request-wallet-test", 2000);
  let snapshot = await getWalletSnapshot(providerId);
  assert.deepEqual(snapshot, {
    providerId,
    availableCredits: 1200,
    reservedCredits: 300,
  });

  await reserve(providerId, "request-wallet-test", 2000);
  snapshot = await getWalletSnapshot(providerId);
  assert.equal(snapshot.reservedCredits, 300);

  await capture(providerId, "request-wallet-test", 2000);
  snapshot = await getWalletSnapshot(providerId);
  assert.equal(snapshot.reservedCredits, 0);

  await reserve(providerId, "request-refund-test", 2000);
  await refund(providerId, "request-refund-test", 2000);
  snapshot = await getWalletSnapshot(providerId);
  assert.deepEqual(snapshot, {
    providerId,
    availableCredits: 1200,
    reservedCredits: 0,
  });

  const ledger = await getLedgerForProvider(providerId);
  assert.deepEqual(
    ledger.map((entry) => entry.entryType),
    ["WELCOME_BONUS", "TOPUP", "RESERVE", "CAPTURE", "RESERVE", "REFUND"]
  );
  assert.equal(commissionFor(1000), 200);
  await assert.rejects(
    () => topup(`provider-${crypto.randomUUID()}`, 100, topupKey),
    IdempotencyConflictError
  );
});
