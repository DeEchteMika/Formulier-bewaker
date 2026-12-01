// Testinzendingen opslaan en ophalen.

import type { Db } from "../db/database.ts";
import type { FormTestResult } from "../forms/submit.ts";
import { type RunStatus, type TestRun, testCodeFor, type Trigger } from "./run.ts";

export type RunWithDomain = TestRun & { domain: string };

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

export function getTestRun(db: Db, id: number): TestRun | undefined {
  return db.prepare("SELECT * FROM test_runs WHERE id = ?").get(id) as TestRun | undefined;
}

export function getTestRunWithDomain(db: Db, id: number): RunWithDomain | undefined {
  return db
    .prepare("SELECT test_runs.*, sites.domain FROM test_runs JOIN sites ON sites.id = test_runs.site_id WHERE test_runs.id = ?")
    .get(id) as RunWithDomain | undefined;
}

/** Maakt een nieuwe test aan (status 'running') met een unieke testcode. */
export function createTestRun(
  db: Db,
  siteId: number,
  trigger: Trigger,
  formUrl: string,
  now = new Date(),
  scheduledFor: string | null = null,
): TestRun {
  return db.transaction(() => {
    const { lastInsertRowid } = db
      .prepare(
        "INSERT INTO test_runs (site_id, triggered_by, test_code, form_url, started_at, scheduled_for) VALUES (?, ?, '', ?, ?, ?)",
      )
      .run(siteId, trigger, formUrl, now.toISOString(), scheduledFor);
    const id = Number(lastInsertRowid);
    db.prepare("UPDATE test_runs SET test_code = ? WHERE id = ?").run(testCodeFor(now, id), id);
    return getTestRun(db, id)!;
  })();
}

/** Slaat de uitkomst van het invullen en versturen op. */
export function saveSubmitResult(
  db: Db,
  id: number,
  result: FormTestResult,
  screenshots: { before: string | null; after: string | null },
  options: { mailCheck?: boolean } = {},
): void {
  // Verstuurd: met testmailbox wachten op de mail ('waiting_for_mail'), zonder testmailbox klaar ('submitted').
  const sent = result.submitted && result.outcome !== "rejected";
  const status: RunStatus = !sent ? "failed" : options.mailCheck ? "waiting_for_mail" : "submitted";
  db.prepare(
    `UPDATE test_runs SET
       status = @status, submit_outcome = @outcome, form_type = @formType, failed_step = @failedStep,
       message = @message, confirmation_text = @confirmation, filled_fields = @filled,
       screenshot_before = @before, screenshot_after = @after,
       submitted_at = CASE WHEN @submitted = 1 THEN ${NOW} ELSE NULL END,
       finished_at = CASE WHEN @status = 'waiting_for_mail' THEN NULL ELSE ${NOW} END
     WHERE id = @id`,
  ).run({
    id,
    status,
    outcome: result.outcome,
    formType: result.formType,
    failedStep: result.failedStep,
    message: result.message,
    confirmation: result.confirmation,
    filled: JSON.stringify(result.filled),
    before: screenshots.before,
    after: screenshots.after,
    submitted: result.submitted ? 1 : 0,
  });
}

/** Verstuurde tests waarvan de mail nog niet is gevonden. */
export function listWaitingForMail(db: Db): TestRun[] {
  return db.prepare("SELECT * FROM test_runs WHERE status = 'waiting_for_mail' ORDER BY id").all() as TestRun[];
}

/** Rondt de mailcontrole af: geslaagd (mail op tijd) of mislukt (geen of te late mail). */
export function finishMailCheck(
  db: Db,
  id: number,
  result: { status: "passed" | "failed"; mailReceivedAt: Date | null; message?: string },
): void {
  db.prepare(
    `UPDATE test_runs SET
       status = @status,
       mail_received_at = @received,
       failed_step = CASE WHEN @status = 'failed' THEN 'mail' ELSE failed_step END,
       message = COALESCE(@message, message),
       finished_at = ${NOW}
     WHERE id = @id`,
  ).run({
    id,
    status: result.status,
    received: result.mailReceivedAt ? result.mailReceivedAt.toISOString() : null,
    message: result.message ?? null,
  });
}

export function failTestRun(db: Db, id: number, message: string): void {
  db.prepare(`UPDATE test_runs SET status = 'failed', message = ?, finished_at = ${NOW} WHERE id = ?`).run(message, id);
}

/** Tests die nog "bezig" stonden toen de tool stopte, krijgen een duidelijke status. */
export function resetInterruptedRuns(db: Db): number {
  return db
    .prepare(
      `UPDATE test_runs SET status = 'failed', message = 'Test onderbroken omdat de tool werd gestopt.', finished_at = ${NOW}
       WHERE status = 'running'`,
    )
    .run().changes;
}

/** De test van vandaag (lokale tijd) voor deze site, als die er is. Voor de regel "max. 1 test per dag". */
export function testRunToday(db: Db, siteId: number, now = new Date()): TestRun | undefined {
  return db
    .prepare(
      `SELECT * FROM test_runs
       WHERE site_id = ? AND date(started_at, 'localtime') = ?
       ORDER BY started_at DESC LIMIT 1`,
    )
    .get(siteId, now.toLocaleDateString("sv-SE")) as TestRun | undefined;
}

export function runningTestRun(db: Db, siteId: number): TestRun | undefined {
  return db.prepare("SELECT * FROM test_runs WHERE site_id = ? AND status = 'running' LIMIT 1").get(siteId) as
    | TestRun
    | undefined;
}

/** De laatste test van elke site, per site-id. */
export function latestRunPerSite(db: Db): Map<number, TestRun> {
  const rows = db
    .prepare(
      `SELECT * FROM test_runs t
       WHERE t.id = (SELECT id FROM test_runs WHERE site_id = t.site_id ORDER BY started_at DESC, id DESC LIMIT 1)`,
    )
    .all() as TestRun[];
  return new Map(rows.map((run) => [run.site_id, run]));
}

/**
 * Per site de laatste test van elke dag (lokale datum "JJJJ-MM-DD") in de afgelopen dagen.
 * Voor de 30-dagenhistorie op het dashboard.
 */
export function dailyRunsPerSite(db: Db, days = 30): Map<number, Map<string, TestRun>> {
  const runs = db
    .prepare(
      `SELECT * FROM test_runs
       WHERE started_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${Math.floor(days) + 1} days')
       ORDER BY started_at ASC, id ASC`,
    )
    .all() as TestRun[];
  const result = new Map<number, Map<string, TestRun>>();
  for (const run of runs) {
    const day = new Date(run.started_at).toLocaleDateString("sv-SE");
    let perDay = result.get(run.site_id);
    if (!perDay) result.set(run.site_id, (perDay = new Map()));
    perDay.set(day, run); // latere test van dezelfde dag overschrijft de eerdere
  }
  return result;
}

/** Tests van de afgelopen dagen, nieuwste eerst. Zonder siteId: van alle sites. */
export function listTestRuns(db: Db, options: { siteId?: number; days?: number } = {}): RunWithDomain[] {
  const { siteId, days = 30 } = options;
  const since = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${Math.floor(days)} days')`;
  const where = siteId === undefined ? "" : "AND test_runs.site_id = @siteId";
  return db
    .prepare(
      `SELECT test_runs.*, sites.domain FROM test_runs JOIN sites ON sites.id = test_runs.site_id
       WHERE test_runs.started_at >= ${since} ${where}
       ORDER BY test_runs.started_at DESC, test_runs.id DESC`,
    )
    .all(siteId === undefined ? {} : { siteId }) as RunWithDomain[];
}
