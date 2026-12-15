import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z.string().optional(),
  DATABASE_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().url().optional()
  ),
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
