import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const envPath = path.join(process.cwd(), ".env");
const examplePath = path.join(process.cwd(), ".env.example");

if (!fs.existsSync(envPath) && fs.existsSync(examplePath)) {
  fs.copyFileSync(examplePath, envPath);
  console.log("Created .env from .env.example");
}

if (!fs.existsSync(envPath)) {
  console.error("Missing .env");
  process.exit(1);
}

let text = fs.readFileSync(envPath, "utf8");
const endings = text.includes("\r\n") ? "\r\n" : "\n";

function get(key) {
  const match = text.match(new RegExp(`^${key}=(.*)$`, "m"));
  return match ? match[1].trim() : undefined;
}

function upsert(key, value) {
  const line = `${key}=${value}`;
  if (new RegExp(`^${key}=`, "m").test(text)) {
    text = text.replace(new RegExp(`^${key}=.*$`, "m"), line);
  } else {
    text = `${text.replace(/\s*$/, "")}${endings}${line}${endings}`;
  }
}

upsert("USE_DATABASE", "true");
upsert("NODE_ENV", "development");
upsert("PORT", "4000");
upsert("PROVIDER_AUTO_VERIFY", "false");
upsert("SMS_PROVIDER", get("SMS_PROVIDER") || "console");
upsert("CORS_ORIGINS", get("CORS_ORIGINS") || "http://localhost:5173,http://localhost:8081,http://localhost:4000");

// Lokalni npm run dev mora biti isti DB kao docker compose db (inače login/admin „nestaju”).
const previousDb = get("DATABASE_URL");
upsert(
  "DATABASE_URL",
  "postgresql://postgres:postgres@localhost:5432/road_assistance?schema=krecem"
);
if (previousDb && !previousDb.includes("localhost:5432") && !previousDb.includes("127.0.0.1:5432")) {
  console.log("DATABASE_URL was remote; switched to local Docker Postgres for reliable local dev.");
  console.log("Keep your remote URL commented in .env if you still need it.");
}

let adminKey = get("CATALOG_ADMIN_KEY");
if (!adminKey) {
  adminKey = `local-admin-${crypto.randomBytes(6).toString("hex")}`;
  upsert("CATALOG_ADMIN_KEY", adminKey);
  console.log(`CATALOG_ADMIN_KEY created. Use this on /admin: ${adminKey}`);
} else {
  console.log(`CATALOG_ADMIN_KEY kept (length ${adminKey.length}). Use that exact value on /admin.`);
}

fs.writeFileSync(envPath, text);
console.log("Updated root .env for local admin + pending verification.");
