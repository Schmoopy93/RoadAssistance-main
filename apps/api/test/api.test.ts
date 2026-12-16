import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/index.js";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createProviderSession } from "../src/domain/provider-auth.service.js";
import { peekCompletionPin } from "../src/domain/completion-pin.service.js";
import { getStore } from "../src/infrastructure/store.js";

let server: Server;
let baseUrl: string;
const TEST_ADMIN_KEY = "test-admin-key-16c";

async function providerCookie(providerId: string): Promise<string> {
  const store = await getStore();
  const provider = await store.findProviderById(providerId);
  assert.ok(provider);
  const session = await createProviderSession(provider);
  return `provider_session=${session.token}`;
}

function adminHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-catalog-admin-key": TEST_ADMIN_KEY,
    ...extra,
  };
}

async function adminTopup(providerId: string, amountRsd: number, idempotencyKey: string) {
  return fetch(`${baseUrl}/api/v1/wallet/topup`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ providerId, amountRsd, idempotencyKey }),
  });
}

function firstCookie(header: string | null): string {
  assert.ok(header);
  return header.split(",")[0]?.split(";")[0] ?? header.split(";")[0];
}

test.before(async () => {
  process.env.NODE_ENV = "test";
  process.env.CATALOG_ADMIN_KEY = TEST_ADMIN_KEY;
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.after(() => {
  server.close();
});

test("health, quote and roadside request flow", async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");

  const ready = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(ready.status, 200);
  assert.equal((await ready.json()).status, "ready");

  const allowedOrigin = await fetch(`${baseUrl}/api/health`, {
    headers: { origin: "http://localhost:5173" }
  });
  assert.equal(allowedOrigin.headers.get("access-control-allow-origin"), "http://localhost:5173");

  const alternateLocalOrigin = await fetch(`${baseUrl}/api/health`, {
    headers: { origin: "http://localhost:5174" }
  });
  assert.equal(alternateLocalOrigin.headers.get("access-control-allow-origin"), "http://localhost:5174");

  const untrustedOrigin = await fetch(`${baseUrl}/api/health`, {
    headers: { origin: "https://untrusted.example" }
  });
  assert.equal(untrustedOrigin.headers.get("access-control-allow-origin"), null);

  const p1 = await providerCookie("provider-1");
  const topupSelfLegacy = await fetch(`${baseUrl}/api/v1/wallet/topup`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({
      providerId: "provider-1",
      amountRsd: 1000,
      idempotencyKey: "api-flow-topup-self-legacy",
      note: "Ručna dopuna kredita",
    }),
  });
  assert.equal(topupSelfLegacy.status, 201);

  const topupWithoutSession = await fetch(`${baseUrl}/api/v1/wallet/topup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      providerId: "provider-1",
      amountRsd: 1000,
      idempotencyKey: "api-flow-topup-no-session",
    }),
  });
  assert.equal(topupWithoutSession.status, 401);

  const topupOk = await adminTopup("provider-1", 1000, "api-flow-topup");
  assert.equal(topupOk.status, 201);

  const selfTopup = await fetch(`${baseUrl}/api/v1/wallet/me/topup`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({
      amountRsd: 500,
      method: "IPS",
      idempotencyKey: "api-flow-self-topup",
    }),
  });
  assert.equal(selfTopup.status, 201);
  const selfTopupBody = await selfTopup.json();
  assert.equal(selfTopupBody.settlement, "simulated");
  assert.equal(selfTopupBody.method, "IPS");

  const quoteResponse = await fetch(`${baseUrl}/api/v1/quotes`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ category: "flat tire", location: { latitude: 44.8176, longitude: 20.4633 } })
  });
  assert.equal(quoteResponse.status, 200);
  const quote = await quoteResponse.json();
  assert.equal(typeof quote.amount, "number");
  assert.ok(quote.amount >= 1800);

  const requestResponse = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ category: "flat tire", location: { latitude: 44.8176, longitude: 20.4633 } })
  });
  assert.equal(requestResponse.status, 201);
  const request = await requestResponse.json();
  assert.equal(request.status, "MATCHING");

  const unauthorizedAccept = await fetch(`${baseUrl}/api/v1/requests/${request.id}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ providerId: "provider-1" })
  });
  assert.equal(unauthorizedAccept.status, 401);

  const acceptResponse = await fetch(`${baseUrl}/api/v1/requests/${request.id}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ providerId: "provider-1" })
  });
  assert.equal(acceptResponse.status, 200);
  const accepted = await acceptResponse.json();
  assert.equal(accepted.completionPin, undefined);

  const getResponse = await fetch(`${baseUrl}/api/v1/requests/${request.id}`);
  assert.equal(getResponse.status, 200);
  assert.equal((await getResponse.json()).completionPin, undefined);

  const cancelResponse = await fetch(`${baseUrl}/api/v1/requests/${request.id}/cancel`, {
    method: "POST"
  });
  assert.equal(cancelResponse.status, 200);
});

test("unverified provider is rejected", async () => {
  const created = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ category: "battery", location: { latitude: 44.8176, longitude: 20.4633 } })
  });
  const request = await created.json();
  const p3 = await providerCookie("provider-3");
  const accepted = await fetch(`${baseUrl}/api/v1/requests/${request.id}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p3 },
    body: JSON.stringify({ providerId: "provider-3" })
  });
  assert.equal(accepted.status, 403);
});

test("professional-only interventions are quoted and assigned to professional providers", async () => {
  const quoteResponse = await fetch(`${baseUrl}/api/v1/quotes`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      category: "ELECTRICAL",
      location: { latitude: 44.8176, longitude: 20.4633 }
    })
  });
  assert.equal(quoteResponse.status, 200);
  const quote = await quoteResponse.json();
  assert.equal(quote.breakdown.code, "ELECTRICAL");
  assert.equal(quote.allowedTiers[0], "PRO_PARTNER");
  assert.equal(quote.etaMinutes, 35);

  const created = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      category: "ELECTRICAL",
      location: { latitude: 44.8176, longitude: 20.4633 }
    })
  });
  const request = await created.json();

  const p1 = await providerCookie("provider-1");
  const rejected = await fetch(`${baseUrl}/api/v1/requests/${request.id}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ providerId: "provider-1" })
  });
  assert.equal(rejected.status, 403);

  const p2 = await providerCookie("provider-2");
  const topupP2 = await adminTopup("provider-2", 5000, "professional-flow-topup");
  assert.equal(topupP2.status, 201);
  const accepted = await fetch(`${baseUrl}/api/v1/requests/${request.id}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p2 },
    body: JSON.stringify({ providerId: "provider-2" })
  });
  assert.equal(accepted.status, 200);

  const cancelProfessional = await fetch(`${baseUrl}/api/v1/requests/${request.id}/cancel`, {
    method: "POST"
  });
  assert.equal(cancelProfessional.status, 200);
});

test("provider fleet status and category gates", async () => {
  const p1 = await providerCookie("provider-1");
  const offline = await fetch(`${baseUrl}/api/v1/providers/provider-1/status`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ status: "OFFLINE" })
  });
  assert.equal(offline.status, 200);
  assert.equal((await offline.json()).workStatus, "OFFLINE");

  const created = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      category: "flat tire",
      location: { latitude: 44.8176, longitude: 20.4633 }
    })
  });
  const request = await created.json();

  const rejectedOffline = await fetch(`${baseUrl}/api/v1/requests/${request.id}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ providerId: "provider-1" })
  });
  assert.equal(rejectedOffline.status, 403);

  const online = await fetch(`${baseUrl}/api/v1/providers/provider-1/status`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ status: "ONLINE_AVAILABLE" })
  });
  assert.equal(online.status, 200);

  const limited = await fetch(`${baseUrl}/api/v1/providers/provider-1/categories`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ categories: ["JUMP_START"] })
  });
  assert.equal(limited.status, 200);

  const rejectedCategory = await fetch(`${baseUrl}/api/v1/requests/${request.id}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ providerId: "provider-1" })
  });
  assert.equal(rejectedCategory.status, 403);

  const restoreCategories = await fetch(`${baseUrl}/api/v1/providers/provider-1/categories`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ categories: ["JUMP_START", "TIRE_ASSIST", "FUEL_DELIVERY"] })
  });
  assert.equal(restoreCategories.status, 200);

  const p3 = await providerCookie("provider-3");
  const unverifiedOnline = await fetch(`${baseUrl}/api/v1/providers/provider-3/status`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p3 },
    body: JSON.stringify({ status: "ONLINE_AVAILABLE" })
  });
  assert.equal(unverifiedOnline.status, 403);
});

test("payment reservation and PIN completion", async () => {
  const p1 = await providerCookie("provider-1");
  const topupOk = await adminTopup("provider-1", 5000, "payment-flow-topup");
  assert.equal(topupOk.status, 201);
  const created = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ category: "flat tire", location: { latitude: 44.8176, longitude: 20.4633 } })
  });
  const request = await created.json();
  const accepted = await fetch(`${baseUrl}/api/v1/requests/${request.id}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: p1 },
    body: JSON.stringify({ providerId: "provider-1" })
  });
  assert.equal(accepted.status, 200);
  const pin = peekCompletionPin(request.id);
  assert.ok(pin);

  const reservation = await fetch(`${baseUrl}/api/v1/payments/reservations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      requestId: request.id,
      amount: request.quote.amount,
      currency: "RSD",
      paymentMethodId: "card-hold"
    })
  });
  assert.equal(reservation.status, 201);
  const invalidPin = await fetch(`${baseUrl}/api/v1/requests/${request.id}/complete`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pin: "9999" })
  });
  assert.equal(invalidPin.status, 400);
  await fetch(`${baseUrl}/api/v1/requests/${request.id}/en-route`, {
    method: "POST",
    headers: { cookie: p1 }
  });
  await fetch(`${baseUrl}/api/v1/requests/${request.id}/on-site`, {
    method: "POST",
    headers: { cookie: p1 }
  });
  const completed = await fetch(`${baseUrl}/api/v1/requests/${request.id}/complete`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pin, rating: 5 })
  });
  assert.equal(completed.status, 200);
});

test("auth OTP, vehicle profile and banned cash request guard", async () => {
  const sendResponse = await fetch(`${baseUrl}/api/v1/auth/otp/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone: "0612223333" })
  });
  assert.equal(sendResponse.status, 200);
  const send = await sendResponse.json();
  assert.equal(send.phone, "+381612223333");
  assert.ok(send.debugCode);

  const verifyResponse = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone: "0612223333", code: send.debugCode })
  });
  assert.equal(verifyResponse.status, 200);
  const verified = await verifyResponse.json();
  assert.equal(verified.user.status, "ACTIVE");
  const customerCookie = firstCookie(verifyResponse.headers.get("set-cookie"));

  const vehicleResponse = await fetch(`${baseUrl}/api/v1/users/${verified.user.id}/vehicle`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: customerCookie },
    body: JSON.stringify({
      make: "Skoda",
      model: "Octavia",
      fuelType: "PETROL",
      licensePlateOptional: "NS-456-CD"
    })
  });
  assert.equal(vehicleResponse.status, 200);
  const vehicle = await vehicleResponse.json();
  assert.equal(vehicle.make, "Skoda");

  const allowedRequest = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: customerCookie },
    body: JSON.stringify({
      category: "flat tire",
      location: { latitude: 44.8176, longitude: 20.4633 }
    })
  });
  assert.equal(allowedRequest.status, 201);

  const banResponse = await fetch(`${baseUrl}/api/v1/users/${verified.user.id}/status`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ status: "BANNED_CASH" })
  });
  assert.equal(banResponse.status, 200);

  const blockedRequest = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: customerCookie },
    body: JSON.stringify({
      category: "flat tire",
      location: { latitude: 44.8176, longitude: 20.4633 }
    })
  });
  assert.equal(blockedRequest.status, 403);

  const logout = await fetch(`${baseUrl}/api/v1/auth/session`, {
    method: "DELETE",
    headers: { cookie: customerCookie },
  });
  assert.equal(logout.status, 204);

  const meAfterLogout = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { cookie: customerCookie },
  });
  assert.equal(meAfterLogout.status, 401);
});

test("OTP session creates authenticated request", async () => {
  const sendResponse = await fetch(`${baseUrl}/api/v1/auth/otp/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone: "0619998877" })
  });
  const send = await sendResponse.json();
  const verifyResponse = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone: "0619998877", code: send.debugCode })
  });
  const verified = await verifyResponse.json();
  const customerCookie = firstCookie(verifyResponse.headers.get("set-cookie"));

  const created = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: customerCookie },
    body: JSON.stringify({
      category: "flat tire",
      location: { latitude: 44.8176, longitude: 20.4633 }
    })
  });
  assert.equal(created.status, 201);
  const request = await created.json();
  const snapshot = await fetch(`${baseUrl}/api/v1/requests/${request.id}`);
  assert.equal(snapshot.status, 200);
  assert.equal((await snapshot.json()).customerId, verified.user.id);
});

test("provider session, profile and service list", async () => {
  const phone = `061${String(Date.now()).slice(-7)}`;
  const registerResponse = await fetch(`${baseUrl}/api/v1/providers/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Test Majstor",
      phone,
      password: "test-password",
      type: "PROFESSIONAL",
      latitude: 44.8176,
      longitude: 20.4633,
      serviceRadiusKm: 30,
      bio: "Specijalista za kvarove na putu.",
      serviceArea: "Beograd i okolina",
      categories: ["MECHANIC", "ELECTRICAL"]
    })
  });
  assert.equal(registerResponse.status, 201);
  const registered = await registerResponse.json();
  assert.ok(registered.id);
  const registerCookie = registerResponse.headers.get("set-cookie")?.split(";")[0];
  assert.ok(registerCookie);

  const meResponse = await fetch(`${baseUrl}/api/v1/providers/me`, {
    headers: { cookie: registerCookie }
  });
  assert.equal(meResponse.status, 200);
  assert.equal((await meResponse.json()).bio, "Specijalista za kvarove na putu.");

  const updateResponse = await fetch(`${baseUrl}/api/v1/providers/me`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      cookie: registerCookie
    },
    body: JSON.stringify({
      bio: "Radim dijagnostiku i servis na terenu.",
      serviceArea: "Beograd, Zemun i Novi Beograd",
      serviceRadiusKm: 40,
      categories: ["MECHANIC"]
    })
  });
  assert.equal(updateResponse.status, 200);
  const updated = await updateResponse.json();
  assert.equal(updated.serviceArea, "Beograd, Zemun i Novi Beograd");
  assert.deepEqual(updated.acceptedCategories, ["MECHANIC"]);

  const loginResponse = await fetch(`${baseUrl}/api/v1/providers/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone, password: "test-password" })
  });
  assert.equal(loginResponse.status, 200);
  const login = await loginResponse.json();
  assert.equal(login.provider.id, registered.id);
  const loginCookie = loginResponse.headers.get("set-cookie")?.split(";")[0];
  assert.ok(loginCookie);

  const requestsResponse = await fetch(`${baseUrl}/api/v1/providers/me/requests`, {
    headers: { cookie: loginCookie }
  });
  assert.equal(requestsResponse.status, 200);
  assert.deepEqual((await requestsResponse.json()).requests, []);

  const createServiceResponse = await fetch(`${baseUrl}/api/v1/providers/me/services`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: loginCookie
    },
    body: JSON.stringify({
      name: "Dijagnostika",
      description: "Pregled električnih sistema",
      priceRsd: 3500
    })
  });
  assert.equal(createServiceResponse.status, 201);
  const service = await createServiceResponse.json();
  assert.equal(service.priceRsd, 3500);

  const servicesResponse = await fetch(`${baseUrl}/api/v1/providers/me/services`, {
    headers: { cookie: loginCookie }
  });
  assert.equal(servicesResponse.status, 200);
  assert.equal((await servicesResponse.json()).services[0].name, "Dijagnostika");

  const publicServicesResponse = await fetch(
    `${baseUrl}/api/v1/providers/${registered.id}/services`
  );
  const publicServicesBody = await publicServicesResponse.text();
  assert.equal(
    publicServicesResponse.status,
    200,
    `${registered.id}: ${publicServicesBody}`
  );
  assert.equal(JSON.parse(publicServicesBody).services[0].priceRsd, 3500);

  const verifyRegistered = await fetch(
    `${baseUrl}/api/v1/providers/${registered.id}/verify`,
    {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ decision: "VERIFIED" }),
    }
  );
  assert.equal(verifyRegistered.status, 200);

  const onlineResponse = await fetch(
    `${baseUrl}/api/v1/providers/${registered.id}/status`,
    {
      method: "POST",
      headers: { "content-type": "application/json", cookie: loginCookie },
      body: JSON.stringify({ status: "ONLINE_AVAILABLE" })
    }
  );
  assert.equal(onlineResponse.status, 200);

  const directRequestResponse = await fetch(`${baseUrl}/api/v1/requests`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      category: "Dijagnostika",
      location: { latitude: 44.8176, longitude: 20.4633 },
      providerId: registered.id,
      serviceId: service.id
    })
  });
  assert.equal(directRequestResponse.status, 201);
  const directRequest = await directRequestResponse.json();
  assert.equal(directRequest.providerId, registered.id);
  assert.equal(directRequest.quote.amount, 3500);

  const offersResponse = await fetch(`${baseUrl}/api/v1/providers/me/offers`, {
    headers: { cookie: loginCookie }
  });
  assert.equal(offersResponse.status, 200);
  const offers = (await offersResponse.json()).offers;
  assert.equal(offers[0].requestId, directRequest.id);

  const acceptOfferResponse = await fetch(
    `${baseUrl}/api/v1/requests/${directRequest.id}/accept`,
    {
      method: "POST",
      headers: { "content-type": "application/json", cookie: loginCookie },
      body: JSON.stringify({ providerId: registered.id })
    }
  );
  assert.equal(acceptOfferResponse.status, 200);
  assert.equal((await acceptOfferResponse.json()).status, "ASSIGNED");

  const logoutResponse = await fetch(`${baseUrl}/api/v1/providers/session`, {
    method: "DELETE",
    headers: { cookie: loginCookie }
  });
  assert.equal(logoutResponse.status, 204);

  const expiredSession = await fetch(`${baseUrl}/api/v1/providers/me`, {
    headers: { cookie: loginCookie }
  });
  assert.equal(expiredSession.status, 401);
});
