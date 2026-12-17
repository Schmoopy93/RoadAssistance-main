import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config/env.js";

const productionBase = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/road_assistance",
  USE_DATABASE: "true",
  CORS_ORIGINS: "https://app.example.rs",
  CATALOG_ADMIN_KEY: "prod-admin-key-16chars",
  SMS_PROVIDER: "http",
  SMS_HTTP_URL: "https://sms.example/send",
  PROVIDER_AUTO_VERIFY: "false",
} as const;

test("production requires an explicit allowed CORS origin", () => {
  assert.throws(
    () => loadConfig({ ...productionBase, CORS_ORIGINS: undefined }),
    /CORS_ORIGINS must contain at least one allowed origin/
  );
});

test("production requires USE_DATABASE=true", () => {
  assert.throws(
    () => loadConfig({ ...productionBase, USE_DATABASE: "false" }),
    /USE_DATABASE=true is required/
  );
});

test("production requires strong CATALOG_ADMIN_KEY", () => {
  assert.throws(
    () => loadConfig({ ...productionBase, CATALOG_ADMIN_KEY: "local-admin-change-me" }),
    /CATALOG_ADMIN_KEY/
  );
  assert.throws(
    () => loadConfig({ ...productionBase, CATALOG_ADMIN_KEY: "short" }),
    /CATALOG_ADMIN_KEY/
  );
});

test("production requires SMS_PROVIDER=http|twilio unless SMS_SIMULATION", () => {
  assert.throws(
    () => loadConfig({ ...productionBase, SMS_PROVIDER: "console" }),
    /SMS_PROVIDER=http\|twilio/
  );
  assert.throws(
    () => loadConfig({ ...productionBase, SMS_HTTP_URL: undefined }),
    /SMS_HTTP_URL/
  );
  assert.throws(
    () => loadConfig({
      ...productionBase,
      SMS_PROVIDER: "twilio",
      SMS_HTTP_URL: undefined,
    }),
    /TWILIO_/
  );
  const twilio = loadConfig({
    ...productionBase,
    SMS_PROVIDER: "twilio",
    SMS_HTTP_URL: undefined,
    TWILIO_ACCOUNT_SID: "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    TWILIO_AUTH_TOKEN: "token-token-token",
    TWILIO_FROM_NUMBER: "+381611111111",
  });
  assert.equal(twilio.nodeEnv, "production");
  const simulated = loadConfig({
    ...productionBase,
    SMS_PROVIDER: "console",
    SMS_HTTP_URL: undefined,
    SMS_SIMULATION: "true",
  });
  assert.equal(simulated.nodeEnv, "production");
});

test("production rejects PROVIDER_AUTO_VERIFY=true", () => {
  assert.throws(
    () => loadConfig({ ...productionBase, PROVIDER_AUTO_VERIFY: "true" }),
    /PROVIDER_AUTO_VERIFY/
  );
});

test("production parses an explicit origin allowlist and port", () => {
  const config = loadConfig({
    ...productionBase,
    PORT: "4100",
    CORS_ORIGINS: "https://app.example.rs, https://ops.example.rs"
  });

  assert.equal(config.port, 4100);
  assert.deepEqual(config.corsOrigins, ["https://app.example.rs", "https://ops.example.rs"]);
});

test("invalid port is rejected", () => {
  assert.throws(
    () => loadConfig({ NODE_ENV: "development", PORT: "70000" }),
    /Invalid application configuration/
  );
});
