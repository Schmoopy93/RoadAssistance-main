import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequestPayload, resolveMobileApiUrl } from "../src/api-config";

test("uses the Expo host for API calls from a device", () => {
  assert.equal(resolveMobileApiUrl(undefined, "192.168.1.20:8081"), "http://192.168.1.20:4000");
});

test("uses an explicitly configured API URL", () => {
  assert.equal(resolveMobileApiUrl("https://api.example.test///", "192.168.1.20:8081"), "https://api.example.test");
});

test("serializes the normalized location shape expected by the API", () => {
  assert.deepEqual(
    createRequestPayload("flat tire", { latitude: 44.8176, longitude: 20.4633, accuracy: 10 }),
    {
      category: "flat tire",
      location: { latitude: 44.8176, longitude: 20.4633, accuracy: 10 }
    }
  );
});
