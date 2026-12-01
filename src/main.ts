// Startpunt van de Formulier-bewaker.
// Later starten hier ook de webinterface en de planner.

import path from "node:path";
import { ConfigError, loadConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";

function main(): void {
  const config = loadConfig();
  const dbFile = path.resolve(config.DATA_DIR, "formulier-bewaker.db");
  const db = openDatabase(dbFile);

  const siteCount = (db.prepare("SELECT COUNT(*) AS n FROM sites").get() as { n: number }).n;
  console.log(`Formulier-bewaker gestart. Database: ${dbFile} (${siteCount} sites)`);
}

try {
  main();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
