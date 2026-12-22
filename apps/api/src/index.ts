import { app, httpServer } from "./app.js";
import { config } from "./config/env.js";
import { loadCatalogFromDatabase } from "./domain/catalog.service.js";

export { app, httpServer, io } from "./app.js";

async function start(): Promise<void> {
  try {
    await loadCatalogFromDatabase();
  } catch (error) {
    console.warn("[catalog] Failed to load catalog from database:", (error as Error).message);
  }
  if (process.env.NODE_ENV !== "test") {
    httpServer.listen(config.port, "0.0.0.0", () => {
      console.log(`Krećem API listening on http://0.0.0.0:${config.port}`);
    });
  }
}

void start();

export default app;
