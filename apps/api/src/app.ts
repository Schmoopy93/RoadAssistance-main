import cors, { type CorsOptions } from "cors";
import express from "express";
import helmet from "helmet";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { config } from "./config/env.js";
import { registerAuthRoutes } from "./modules/auth/auth.routes.js";
import { registerCatalogRoutes } from "./modules/catalog/catalog.routes.js";
import { registerCatalogProposalRoutes } from "./modules/catalog/catalog-proposals.routes.js";
import { registerProviderDocumentRoutes } from "./modules/providers/provider-documents.routes.js";
import { registerPaymentRoutes } from "./modules/payments/payments.routes.js";
import { registerProviderRoutes } from "./modules/providers/providers.routes.js";
import { registerQuoteRoutes } from "./modules/quotes/quotes.routes.js";
import { registerRequestRoutes } from "./modules/requests/requests.routes.js";
import { registerWalletRoutes } from "./modules/wallet/wallet.routes.js";
import { registerTrackingGateway } from "./modules/tracking/tracking.gateway.js";
import { pingStoreDatabase } from "./infrastructure/store.js";

export const app = express();
export const httpServer = createServer(app);
const router = express.Router();
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const webDistCandidates = [
  path.resolve(process.cwd(), "apps/web/dist"),
  path.resolve(process.cwd(), "../web/dist"),
  path.resolve(moduleDir, "../../web/dist"),
  path.resolve(moduleDir, "../../../apps/web/dist"),
];
const webDistPath =
  webDistCandidates.find((candidate) => existsSync(path.join(candidate, "index.html")))
  ?? webDistCandidates[0];
const webIndexPath = path.join(webDistPath, "index.html");

if (config.nodeEnv === "production") {
  app.set("trust proxy", 1);
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin || config.corsOrigins.includes(origin)) return true;
  return config.nodeEnv !== "production" &&
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin);
}

function corsOrigin(
  origin: string | undefined,
  callback: (error: Error | null, allow?: boolean) => void
): void {
  callback(null, isAllowedOrigin(origin));
}

export const io = new Server(httpServer, {
  cors: { origin: corsOrigin, credentials: true },
});

const corsOptions: CorsOptions = {
  origin: corsOrigin,
  credentials: true
};

app.use(helmet({
  contentSecurityPolicy: false,
  strictTransportSecurity: config.nodeEnv === "production" ? undefined : false
}));
app.use(cors(corsOptions));
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "krecem-api" });
});

app.get("/api/health/ready", async (_req, res) => {
  const dbOk = await pingStoreDatabase();
  if (!dbOk && config.nodeEnv === "production") {
    return res.status(503).json({ status: "not_ready", service: "krecem-api", database: false });
  }
  return res.json({
    status: "ready",
    service: "krecem-api",
    database: dbOk,
  });
});

registerAuthRoutes(router);
registerCatalogRoutes(router);
registerCatalogProposalRoutes(router);
registerProviderDocumentRoutes(router);
registerQuoteRoutes(router);
registerRequestRoutes(router, io);
registerPaymentRoutes(router);
registerProviderRoutes(router);
registerWalletRoutes(router);
app.use(router);

if (existsSync(webIndexPath)) {
  app.use(express.static(webDistPath, { index: false }));
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path.startsWith("/api") || req.path.startsWith("/socket.io")) return next();
    return res.sendFile(webIndexPath);
  });
}

registerTrackingGateway(io);
