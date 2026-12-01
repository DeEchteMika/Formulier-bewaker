// Startpunt van de Formulier-bewaker: instellingen, database en webinterface.
// Later start hier ook de planner.

import path from "node:path";
import { ConfigError, loadConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";
import { buildServer } from "./web/server.ts";

// Alleen bereikbaar vanaf deze computer, niet vanaf het netwerk. Daardoor is geen inlog nodig.
const HOST = "127.0.0.1";

async function main(): Promise<void> {
  const config = loadConfig();
  const dbFile = path.resolve(config.DATA_DIR, "formulier-bewaker.db");
  const db = openDatabase(dbFile);

  const app = await buildServer(db);
  await app.listen({ host: HOST, port: config.PORT });

  console.log("Formulier-bewaker gestart.");
  console.log(`  Dashboard: http://localhost:${config.PORT}`);
  console.log(`  Database:  ${dbFile}`);
  console.log("Stoppen: Ctrl+C");

  const stop = async () => {
    await app.close();
    db.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    console.error(error.message);
  } else if ((error as { code?: string })?.code === "EADDRINUSE") {
    console.error("De poort is al in gebruik. Draait de Formulier-bewaker al, of kies een andere PORT in .env.");
  } else {
    console.error(error);
  }
  process.exit(1);
});
