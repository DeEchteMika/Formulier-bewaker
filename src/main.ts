// Startpunt van de Formulier-bewaker: instellingen, database, formuliercontrole en webinterface.
// Later start hier ook de planner.

import path from "node:path";
import { ConfigError, loadConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";
import { closeBrowser } from "./forms/browser.ts";
import { createSiteChecker } from "./forms/site-checker.ts";
import { createNotifier } from "./alerts/notifier.ts";
import { createMailChecker } from "./mail/mail-checker.ts";
import { createImapMailbox } from "./mail/mailbox.ts";
import { resetInterruptedRuns } from "./runs/repository.ts";
import { createTestRunner } from "./runs/test-runner.ts";
import { createScheduler } from "./scheduler/scheduler.ts";
import { listUncheckedSiteIds, resetInterruptedChecks } from "./sites/repository.ts";
import { buildServer } from "./web/server.ts";
import { VERSION } from "./version.ts";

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
  const notifier = createNotifier(db, {
    slackWebhookUrl: config.SLACK_WEBHOOK_URL,
    mail:
      config.SMTP_HOST && config.ALERT_EMAIL_TO
        ? {
            host: config.SMTP_HOST,
            port: config.SMTP_PORT,
            user: config.SMTP_USER,
            password: config.SMTP_PASSWORD,
            from: config.ALERT_EMAIL_FROM ?? config.SMTP_USER ?? "formulier-bewaker@localhost",
            to: config.ALERT_EMAIL_TO,
          }
        : undefined,
    dashboardUrl: `http://localhost:${config.PORT}`,
  });

  // Mailcontrole (stap 7): alleen als de testmailbox in .env staat.
  const mailbox =
    config.MAILBOX_HOST && config.MAILBOX_USER && config.MAILBOX_PASSWORD
      ? createImapMailbox({
          host: config.MAILBOX_HOST,
          port: config.MAILBOX_PORT,
          user: config.MAILBOX_USER,
          password: config.MAILBOX_PASSWORD,
          folder: config.MAILBOX_FOLDER,
        })
      : null;
  const mailChecker = mailbox
    ? createMailChecker(db, mailbox, { onFinished: (runId) => notifier.handleRun(runId) })
    : null;

  const runner = createTestRunner(db, screenshotDir, {
    email: config.TEST_EMAIL,
    fallbackEmail: config.TEST_EMAIL_FALLBACK,
    mailCheck: mailbox !== null,
    onFinished: (runId) => notifier.handleRun(runId),
  });

  const scheduler = createScheduler(db, {
    startTest: (id, trigger, scheduledFor) => runner.start(id, trigger, scheduledFor),
  });

  const app = await buildServer(db, {
    requestCheck: (id) => checker.request(id),
    startTest: (id) => runner.start(id, "manual"),
    screenshotDir,
    onSitesChanged: () => scheduler.tick(),
    alertChannels: notifier.channels,
    mailStatus: () => mailChecker?.status() ?? null,
  });
  await app.listen({ host: HOST, port: config.PORT });

  console.log(`Formulier-bewaker ${VERSION} gestart.`);
  console.log(`  Dashboard: http://localhost:${config.PORT}`);
  console.log(`  Database:  ${dbFile}`);
  console.log("Stoppen: Ctrl+C");

  // Sites die nog nooit gecontroleerd zijn (bijv. toegevoegd vóór deze functie) nu alsnog controleren.
  for (const id of listUncheckedSiteIds(db)) checker.request(id);

  // Planner: direct een eerste ronde (gemiste tests inhalen), daarna elke minuut.
  scheduler.start();

  // Meldingen die niet verstuurd konden worden (Slack/mail tijdelijk onbereikbaar): elke minuut opnieuw proberen.
  const channels = [notifier.channels.slack && "Slack", notifier.channels.mail && "mail"].filter(Boolean);
  console.log(`  Meldingen: dashboard${channels.length ? ` + ${channels.join(" + ")}` : " (Slack/mail niet ingesteld)"}`);
  console.log(
    `  Mailcontrole: ${mailbox ? `aan (${mailbox.label})` : "uit (testmailbox niet ingesteld in .env)"}`,
  );
  const checkMail = () =>
    mailChecker?.tick().catch((error) => console.error("Mailcontrole liep vast:", error));
  void checkMail(); // direct: tests die nog op mail wachtten toen de tool stopte

  const retryTimer = setInterval(() => {
    notifier.retryPending().catch((error) => console.error("Opnieuw versturen van meldingen mislukt:", error));
    void checkMail();
  }, 60_000);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    scheduler.stop();
    clearInterval(retryTimer);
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
