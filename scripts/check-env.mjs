import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const candidates = [".env", ".env.local", "apps/api/.env", "apps/web/.env"];

for (const relative of candidates) {
  const full = path.join(root, relative);
  console.log(`${relative}: ${fs.existsSync(full) ? "EXISTS" : "missing"}`);
}

const envPath = path.join(root, ".env");
if (!fs.existsSync(envPath)) {
  console.log("No root .env — copy from .env.example");
  process.exit(1);
}

const map = {};
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const index = trimmed.indexOf("=");
  if (index < 0) continue;
  map[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim();
}

function report(key, transform) {
  if (!(key in map)) {
    console.log(`${key}: (not set)`);
    return;
  }
  console.log(`${key}: ${transform(map[key])}`);
}

report("NODE_ENV", (v) => v || "(empty)");
report("USE_DATABASE", (v) => v || "(empty)");
report("PORT", (v) => v || "(empty)");
report("PROVIDER_AUTO_VERIFY", (v) => v || "(empty)");
report("CORS_ORIGINS", (v) => v || "(empty)");
report("SMS_PROVIDER", (v) => v || "(empty)");
report("CATALOG_ADMIN_KEY", (v) => {
  const quoted = (v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"));
  return `set, length=${v.length}${quoted ? " (quoted — may break header match)" : ""}`;
});
report("DATABASE_URL", (v) => {
  try {
    const url = new URL(v);
    const schema = url.searchParams.get("schema");
    return `${url.protocol}//${url.hostname}:${url.port || "5432"}${url.pathname}${schema ? `?schema=${schema}` : ""}`;
  } catch {
    return "(invalid URL)";
  }
});

console.log("API loads env via: apps/api `tsx --env-file=../../.env` (repo root .env)");
console.log("Docker app ignores root .env secrets except what docker-compose.yml sets");
