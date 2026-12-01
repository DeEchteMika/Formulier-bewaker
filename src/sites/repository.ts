// Sites opslaan en ophalen uit de database.

import type { Db } from "../db/database.ts";
import type { CheckDetails } from "../forms/check.ts";
import type { Site, SiteCheckStatus } from "./site.ts";
import type { SiteInput } from "./validation.ts";

export class DuplicateDomainError extends Error {
  constructor(domain: string) {
    super(`${domain} staat er al in.`);
  }
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string })?.code === "SQLITE_CONSTRAINT_UNIQUE";
}

function toParams(input: SiteInput) {
  return {
    domain: input.domain,
    form_url: input.formUrl,
    enabled: input.enabled ? 1 : 0,
    schedule_type: input.scheduleType,
    fixed_time: input.fixedTime,
    window_start: input.windowStart,
    window_end: input.windowEnd,
    frequency: input.frequency,
  };
}

export function listSites(db: Db): Site[] {
  return db.prepare("SELECT * FROM sites ORDER BY domain").all() as Site[];
}

export function getSite(db: Db, id: number): Site | undefined {
  return db.prepare("SELECT * FROM sites WHERE id = ?").get(id) as Site | undefined;
}

/** Voegt een site toe en geeft het nieuwe id terug. */
export function createSite(db: Db, input: SiteInput): number {
  try {
    const result = db
      .prepare(
        `INSERT INTO sites (domain, form_url, enabled, schedule_type, fixed_time, window_start, window_end, frequency)
         VALUES (@domain, @form_url, @enabled, @schedule_type, @fixed_time, @window_start, @window_end, @frequency)`,
      )
      .run(toParams(input));
    return Number(result.lastInsertRowid);
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateDomainError(input.domain);
    throw error;
  }
}

/**
 * Wijzigt een site. Geeft false als de site niet bestaat.
 * next_run_at wordt leeggemaakt, zodat de planner het volgende testmoment opnieuw berekent.
 */
export function updateSite(db: Db, id: number, input: SiteInput): boolean {
  try {
    const result = db
      .prepare(
        `UPDATE sites SET
           domain = @domain, form_url = @form_url, enabled = @enabled,
           schedule_type = @schedule_type, fixed_time = @fixed_time,
           window_start = @window_start, window_end = @window_end, frequency = @frequency,
           next_run_at = NULL, updated_at = ${NOW}
         WHERE id = @id`,
      )
      .run({ ...toParams(input), id });
    return result.changes > 0;
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateDomainError(input.domain);
    throw error;
  }
}

/** Markeert dat er een formuliercontrole loopt (zichtbaar als "bezig" in de interface). */
export function markCheckRunning(db: Db, id: number): void {
  db.prepare("UPDATE sites SET check_status = 'running' WHERE id = ?").run(id);
}

/** Slaat de uitkomst van een formuliercontrole op. */
export function saveCheckResult(
  db: Db,
  id: number,
  result: { status: SiteCheckStatus; message: string; details: CheckDetails | null; screenshot: string | null },
): void {
  db.prepare(
    `UPDATE sites SET check_status = ?, check_message = ?, check_details = ?, check_screenshot = ?,
       last_check_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`,
  ).run(result.status, result.message, result.details ? JSON.stringify(result.details) : null, result.screenshot, id);
}

/** Controles die nog "bezig" stonden toen de tool stopte, krijgen een duidelijke status. */
export function resetInterruptedChecks(db: Db): number {
  return db
    .prepare(
      `UPDATE sites SET check_status = 'error',
         check_message = 'Controle onderbroken omdat de tool werd gestopt. Klik op "Nu controleren".'
       WHERE check_status = 'running'`,
    )
    .run().changes;
}

/** Sites waarvan het formulier nog nooit gecontroleerd is. */
export function listUncheckedSiteIds(db: Db): number[] {
  return (db.prepare("SELECT id FROM sites WHERE check_status IS NULL ORDER BY id").all() as { id: number }[]).map(
    (row) => row.id,
  );
}

/** Aantal opgeslagen testresultaten van een site. */
export function countTestRuns(db: Db, id: number): number {
  return (db.prepare("SELECT COUNT(*) AS n FROM test_runs WHERE site_id = ?").get(id) as { n: number }).n;
}

/** Bestandsnamen van alle screenshots die bij een site horen (controle en tests). */
export function screenshotsOfSite(db: Db, id: number): string[] {
  const rows = db
    .prepare(
      `SELECT check_screenshot AS file FROM sites WHERE id = ? AND check_screenshot IS NOT NULL
       UNION
       SELECT screenshot_before FROM test_runs WHERE site_id = ? AND screenshot_before IS NOT NULL
       UNION
       SELECT screenshot_after FROM test_runs WHERE site_id = ? AND screenshot_after IS NOT NULL`,
    )
    .all(id, id, id) as { file: string }[];
  return rows.map((row) => row.file);
}

/** Verwijdert een site met al zijn testresultaten. Geeft false als de site niet bestaat. */
export function deleteSite(db: Db, id: number): boolean {
  return db.prepare("DELETE FROM sites WHERE id = ?").run(id).changes > 0;
}

/** Sites die automatisch getest worden: ingeschakeld en niet "alleen handmatig". */
export function listScheduledSites(db: Db): Site[] {
  return db.prepare("SELECT * FROM sites WHERE enabled = 1 AND frequency != 'manual' ORDER BY id").all() as Site[];
}

/** Sites met een losse, ingeplande test (ongeacht de vaste planning). */
export function listSitesWithOneOff(db: Db): Site[] {
  return db.prepare("SELECT * FROM sites WHERE one_off_at IS NOT NULL ORDER BY one_off_at").all() as Site[];
}

/** Zet of wist de losse, ingeplande test van een site. */
export function setOneOffAt(db: Db, id: number, at: Date | null): void {
  db.prepare("UPDATE sites SET one_off_at = ? WHERE id = ?").run(at ? at.toISOString() : null, id);
}

/** Slaat het volgende testmoment op (null = geen planning). */
export function setNextRunAt(db: Db, id: number, next: Date | null): void {
  db.prepare("UPDATE sites SET next_run_at = ? WHERE id = ?").run(next ? next.toISOString() : null, id);
}

/** Zet een site aan of uit. De testhistorie blijft bewaard. Geeft false als de site niet bestaat. */
export function setSiteEnabled(db: Db, id: number, enabled: boolean): boolean {
  const result = db
    .prepare(`UPDATE sites SET enabled = ?, next_run_at = NULL, updated_at = ${NOW} WHERE id = ?`)
    .run(enabled ? 1 : 0, id);
  return result.changes > 0;
}
