// Voert testinzendingen uit op de achtergrond en slaat het resultaat en de screenshots op.

import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import type { Browser } from "playwright";
import type { Db } from "../db/database.ts";
import { getBrowser } from "../forms/browser.ts";
import { runFormTest } from "../forms/submit.ts";
import { JobQueue } from "../queue.ts";
import { getSite, saveCheckResult } from "../sites/repository.ts";
import { formUrlFor } from "../sites/site.ts";
import { createTestRun, failTestRun, getTestRun, saveSubmitResult } from "./repository.ts";
import type { Trigger } from "./run.ts";

export interface TestRunner {
  /** Start een test voor een site en geeft het id van de test terug. De test draait op de achtergrond. */
  start(siteId: number, trigger: Trigger, scheduledFor?: string): number;
  idle(): Promise<void>;
}

export interface TestRunnerOptions {
  /** Wordt aangeroepen als een test klaar is (bijv. om een melding te maken). */
  onFinished?: (runId: number) => Promise<void> | void;
  email: string;
  fallbackEmail?: string;
  /** true = er is een testmailbox: verstuurde tests wachten daarna op de mail. */
  mailCheck?: boolean;
  browserProvider?: () => Promise<Browser>;
  submitTimeoutMs?: number;
}

export function createTestRunner(db: Db, screenshotDir: string, options: TestRunnerOptions): TestRunner {
  const { email, fallbackEmail, browserProvider = getBrowser, submitTimeoutMs, onFinished, mailCheck = false } = options;
  const finished = async (runId: number) => {
    try {
      await onFinished?.(runId);
    } catch (error) {
      console.error(`Melding voor test ${runId} mislukt:`, error);
    }
  };
  mkdirSync(screenshotDir, { recursive: true });

  const queue = new JobQueue("Test", async (runId) => {
    const run = getTestRun(db, runId);
    const site = run ? getSite(db, run.site_id) : undefined;
    if (!run || !site) return;

    const before = `run-${run.id}-voor.jpg`;
    const after = `run-${run.id}-na.jpg`;
    const time = new Date().toLocaleTimeString("nl-NL");

    try {
      const browser = await browserProvider();
      const result = await runFormTest(browser, {
        url: run.form_url,
        testCode: run.test_code,
        email,
        fallbackEmail,
        screenshotBefore: path.join(screenshotDir, before),
        screenshotAfter: path.join(screenshotDir, after),
        submitTimeoutMs,
      });

      // Site verwijderd tijdens de test: niets opslaan, screenshots opruimen.
      if (!getTestRun(db, run.id)) {
        for (const file of [before, after]) rmSync(path.join(screenshotDir, file), { force: true });
        return;
      }
      saveSubmitResult(
        db,
        run.id,
        result,
        { before: result.screenshotBefore ? before : null, after: result.screenshotAfter ? after : null },
        { mailCheck },
      );
      // De test heeft de pagina net bekeken: werk de formuliercontrole van de site bij, zodat die nooit verouderd is.
      if (result.check) {
        saveCheckResult(db, site.id, { ...result.check, screenshot: getSite(db, site.id)?.check_screenshot ?? null });
      }
      console.log(`[${time}] Test ${run.test_code} ${site.domain}: ${result.message}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
      failTestRun(db, run.id, `De test zelf is mislukt: ${reason}`);
      console.error(`[${time}] Test ${run.test_code} ${site.domain} mislukt:`, error);
    }
    if (getTestRun(db, run.id)) await finished(run.id);
  });

  return {
    start(siteId, trigger, scheduledFor) {
      const site = getSite(db, siteId);
      if (!site) throw new Error(`Site ${siteId} bestaat niet.`);
      const run = createTestRun(db, site.id, trigger, formUrlFor(site), new Date(), scheduledFor ?? null);
      queue.request(run.id);
      return run.id;
    },
    idle: () => queue.idle(),
  };
}
