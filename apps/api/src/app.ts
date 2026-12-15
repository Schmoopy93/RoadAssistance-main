import cors, { type CorsOptions } from "cors";
import express from "express";
import helmet from "helmet";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { config } from "./config/env.js";
import { registerAuthRoutes } from "./modules/auth/auth.routes.js";
import { registerCatalogRoutes } from "./modules/catalog/catalog.routes.js";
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

export const io = new Server(httpServer, { cors: { origin: corsOrigin } });

const corsOptions: CorsOptions = {
  origin: corsOrigin,
  credentials: true
};

app.use(helmet({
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
registerQuoteRoutes(router);
registerRequestRoutes(router, io);
registerPaymentRoutes(router);
registerProviderRoutes(router);
registerWalletRoutes(router);
app.use(router);

registerTrackingGateway(io);
