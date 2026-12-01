// Startpunt van de Formulier-bewaker: instellingen, database, formuliercontrole en webinterface.
// Later start hier ook de planner.

import path from "node:path";
import { ConfigError, loadConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";
import { closeBrowser } from "./forms/browser.ts";
import { createSiteChecker } from "./forms/site-checker.ts";
import { resetInterruptedRuns } from "./runs/repository.ts";
import { createTestRunner } from "./runs/test-runner.ts";
import { createScheduler } from "./scheduler/scheduler.ts";
import { listUncheckedSiteIds, resetInterruptedChecks } from "./sites/repository.ts";
import { buildServer } from "./web/server.ts";

// Alleen bereikbaar vanaf deze computer, niet vanaf het netwerk. Daardoor is geen inlog nodig.
const HOST = "127.0.0.1";

async function main(): Promise<void> {
  const config = loadConfig();
  const dataDir = path.resolve(config.DATA_DIR);
  const dbFile = path.join(dataDir, "formulier-bewaker.db");
  const screenshotDir = path.join(dataDir, "screenshots");
  const db = openDatabase(dbFile);

  resetInterruptedChecks(db);
  resetInterruptedRuns(db);
  const checker = createSiteChecker(db, screenshotDir);
  const runner = createTestRunner(db, screenshotDir, {
    email: config.TEST_EMAIL,
    fallbackEmail: config.TEST_EMAIL_FALLBACK,
  });

  const scheduler = createScheduler(db, {
    startTest: (id, trigger, scheduledFor) => runner.start(id, trigger, scheduledFor),
  });

  const app = await buildServer(db, {
    requestCheck: (id) => checker.request(id),
    startTest: (id) => runner.start(id, "manual"),
    screenshotDir,
    onSitesChanged: () => scheduler.tick(),
  });
  await app.listen({ host: HOST, port: config.PORT });

  console.log("Formulier-bewaker gestart.");
  console.log(`  Dashboard: http://localhost:${config.PORT}`);
  console.log(`  Database:  ${dbFile}`);
  console.log("Stoppen: Ctrl+C");

  // Sites die nog nooit gecontroleerd zijn (bijv. toegevoegd vóór deze functie) nu alsnog controleren.
  for (const id of listUncheckedSiteIds(db)) checker.request(id);

  // Planner: direct een eerste ronde (gemiste tests inhalen), daarna elke minuut.
  scheduler.start();

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    scheduler.stop();
    await app.close();
    await closeBrowser();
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
