import { app, httpServer } from "./app.js";
import { config } from "./config/env.js";

export { app, httpServer, io } from "./app.js";

if (process.env.NODE_ENV !== "test") {
  httpServer.listen(config.port, () => {
    console.log(`PomoćNaPutu API listening on http://localhost:${config.port}`);
  });
}

export default app;
