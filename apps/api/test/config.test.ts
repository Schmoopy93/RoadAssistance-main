import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config/env.js";

test("production requires an explicit allowed CORS origin", () => {
  assert.throws(
    () => loadConfig({ NODE_ENV: "production" }),
    /CORS_ORIGINS must contain at least one allowed origin/
  );
});

test("production parses an explicit origin allowlist and port", () => {
  const config = loadConfig({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/road_assistance",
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
