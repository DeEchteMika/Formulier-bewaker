// Meldingen opslaan en ophalen.

import type { Db } from "../db/database.ts";
import type { Alert, AlertKind, AlertWithDomain, DeliveryStatus } from "./alert.ts";

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const WITH_DOMAIN = "SELECT alerts.*, sites.domain FROM alerts JOIN sites ON sites.id = alerts.site_id";

export function createAlert(
  db: Db,
  alert: { siteId: number; runId: number | null; kind: AlertKind; title: string; message: string; formUrl: string },
  channels: { slack: boolean; mail: boolean },
): number {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO alerts (site_id, run_id, kind, title, message, form_url, slack_status, mail_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      alert.siteId,
      alert.runId,
      alert.kind,
      alert.title,
      alert.message,
      alert.formUrl,
      channels.slack ? "pending" : "off",
      channels.mail ? "pending" : "off",
    );
  return Number(lastInsertRowid);
}

export function getAlert(db: Db, id: number): AlertWithDomain | undefined {
  return db.prepare(`${WITH_DOMAIN} WHERE alerts.id = ?`).get(id) as AlertWithDomain | undefined;
}

/** Nieuwste meldingen eerst. */
export function listAlerts(db: Db, options: { limit?: number; days?: number } = {}): AlertWithDomain[] {
  const { limit = 200, days = 30 } = options;
  return db
    .prepare(
      `${WITH_DOMAIN} WHERE alerts.created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${Math.floor(days)} days')
       ORDER BY alerts.created_at DESC, alerts.id DESC LIMIT ?`,
    )
    .all(limit) as AlertWithDomain[];
}

export function countUnread(db: Db): number {
  return (db.prepare("SELECT COUNT(*) AS n FROM alerts WHERE read_at IS NULL").get() as { n: number }).n;
}

export function markRead(db: Db, id: number): void {
  db.prepare(`UPDATE alerts SET read_at = ${NOW} WHERE id = ? AND read_at IS NULL`).run(id);
}

export function markAllRead(db: Db): void {
  db.prepare(`UPDATE alerts SET read_at = ${NOW} WHERE read_at IS NULL`).run();
}

/** Meldingen die nog naar Slack of mail moeten (of een nieuwe poging nodig hebben). */
export function listUndelivered(db: Db, maxAttempts: number): AlertWithDomain[] {
  return db
    .prepare(
      `${WITH_DOMAIN}
       WHERE (alerts.slack_status IN ('pending', 'failed') OR alerts.mail_status IN ('pending', 'failed'))
         AND alerts.attempts < ?
         -- Nieuwe meldingen worden direct verstuurd; die pas meenemen als dat al geprobeerd is (of > 2 min geleden).
         AND (alerts.attempts > 0 OR alerts.created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 minutes'))
         AND alerts.created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')
       ORDER BY alerts.id`,
    )
    .all(maxAttempts) as AlertWithDomain[];
}

export function saveDelivery(
  db: Db,
  id: number,
  result: { slack: DeliveryStatus; mail: DeliveryStatus; error: string | null },
): void {
  db.prepare(
    "UPDATE alerts SET slack_status = ?, mail_status = ?, last_error = ?, attempts = attempts + 1 WHERE id = ?",
  ).run(result.slack, result.mail, result.error, id);
}

export type { Alert };
