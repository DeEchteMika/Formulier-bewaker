// Sites opslaan en ophalen uit de database.

import type { Db } from "../db/database.ts";
import type { Site } from "./site.ts";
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

/** Zet een site aan of uit. De testhistorie blijft bewaard. Geeft false als de site niet bestaat. */
export function setSiteEnabled(db: Db, id: number, enabled: boolean): boolean {
  const result = db
    .prepare(`UPDATE sites SET enabled = ?, next_run_at = NULL, updated_at = ${NOW} WHERE id = ?`)
    .run(enabled ? 1 : 0, id);
  return result.changes > 0;
}
