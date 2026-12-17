import { z } from "zod";

const WEAK_ADMIN_KEYS = new Set([
  "local-admin-change-me",
  "change-me",
  "admin",
  "secret",
]);

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z.string().optional(),
  DATABASE_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().url().optional()
  ),
  USE_DATABASE: z.string().optional(),
  CATALOG_ADMIN_KEY: z.string().optional(),
  SMS_PROVIDER: z.string().optional(),
  SMS_SIMULATION: z.string().optional(),
  OTP_SIMULATION: z.string().optional(),
  SMS_HTTP_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().url().optional()
  ),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),
  PROVIDER_AUTO_VERIFY: z.string().optional(),
  DEMO_CUSTOMER_ID: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().uuid().optional()
  )
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  port: number;
  corsOrigins: string[];
  databaseUrl?: string;
}

function normalizeAdminKey(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function loadConfig(source: NodeJS.ProcessEnv): AppConfig {
  const parsed = configSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid application configuration: ${parsed.error.message}`);
  }

  const corsOrigins = parsed.data.CORS_ORIGINS
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (parsed.data.NODE_ENV === "production") {
    if (!corsOrigins || corsOrigins.length === 0) {
      throw new Error("CORS_ORIGINS must contain at least one allowed origin in production.");
    }
    if (!parsed.data.DATABASE_URL) {
      throw new Error("DATABASE_URL is required in production.");
    }
    if (parsed.data.USE_DATABASE !== "true") {
      throw new Error("USE_DATABASE=true is required in production.");
    }

    const adminKey = normalizeAdminKey(parsed.data.CATALOG_ADMIN_KEY);
    if (!adminKey || adminKey.length < 16) {
      throw new Error("CATALOG_ADMIN_KEY must be set to a strong value (min 16 chars) in production.");
    }
    if (WEAK_ADMIN_KEYS.has(adminKey.toLowerCase())) {
      throw new Error("CATALOG_ADMIN_KEY must not use a weak default value in production.");
    }

    const smsSimulation = ["true", "1", "yes"].includes(
      (parsed.data.SMS_SIMULATION ?? parsed.data.OTP_SIMULATION ?? "").trim().toLowerCase()
    );
    const smsProvider = (parsed.data.SMS_PROVIDER ?? "console").trim().toLowerCase();
    if (!smsSimulation) {
      if (smsProvider !== "http" && smsProvider !== "twilio") {
        throw new Error(
          "SMS_PROVIDER=http|twilio is required in production (or set SMS_SIMULATION=true for demo OTP)."
        );
      }
      if (smsProvider === "http" && !parsed.data.SMS_HTTP_URL) {
        throw new Error("SMS_HTTP_URL is required in production when SMS_PROVIDER=http.");
      }
      if (smsProvider === "twilio") {
        const sid = parsed.data.TWILIO_ACCOUNT_SID?.trim();
        const token = parsed.data.TWILIO_AUTH_TOKEN?.trim();
        const from = parsed.data.TWILIO_FROM_NUMBER?.trim();
        if (!sid || !token || !from) {
          throw new Error(
            "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER are required when SMS_PROVIDER=twilio."
          );
        }
      }
    }

    if (parsed.data.PROVIDER_AUTO_VERIFY === "true") {
      throw new Error("PROVIDER_AUTO_VERIFY must not be true in production.");
    }
  }

  return {
    nodeEnv: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    corsOrigins: corsOrigins ?? [
      "http://localhost:5173",
      "http://localhost:8081",
      "http://localhost:19006"
    ],
    databaseUrl: parsed.data.DATABASE_URL
  };
}

export const config = loadConfig(process.env);
