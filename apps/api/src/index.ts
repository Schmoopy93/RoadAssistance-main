import { app, httpServer } from "./app.js";
import { config } from "./config/env.js";

export { app, httpServer, io } from "./app.js";

if (process.env.NODE_ENV !== "test") {
  httpServer.listen(config.port, "0.0.0.0", () => {
    console.log(`Krećem API listening on http://0.0.0.0:${config.port}`);
  });
}

export default app;
