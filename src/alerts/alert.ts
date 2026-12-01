// Een melding: wanneer er een komt, en hoe hij eruitziet.

import type { TestRun } from "../runs/run.ts";
import type { Badge } from "../sites/site.ts";

export type AlertKind = "failed" | "unconfirmed" | "recovered";
export type DeliveryStatus = "off" | "pending" | "sent" | "failed";

export interface Alert {
  id: number;
  site_id: number;
  run_id: number | null;
  kind: AlertKind;
  title: string;
  message: string;
  form_url: string;
  created_at: string;
  read_at: string | null;
  slack_status: DeliveryStatus;
  mail_status: DeliveryStatus;
  attempts: number;
  last_error: string | null;
}

export type AlertWithDomain = Alert & { domain: string };

type RunInfo = Pick<TestRun, "status" | "submit_outcome" | "message">;

/**
 * Welke melding hoort bij een afgeronde test?
 * - mislukt                         → "Test mislukt" (met de oorzaak)
 * - verstuurd, geen bevestiging     → "Geen bevestiging gezien"
 * - gelukt na een eerdere probleemtest → "Weer in orde"
 * - gelukt na een gelukte test      → geen melding
 */
export function alertForRun(
  run: RunInfo,
  previous: RunInfo | undefined,
): { kind: AlertKind; title: string; message: string } | null {
  if (run.status === "failed") {
    return { kind: "failed", title: "Test mislukt", message: run.message ?? "Onbekende oorzaak." };
  }
  if (run.status === "submitted" && run.submit_outcome === "unconfirmed") {
    return {
      kind: "unconfirmed",
      title: "Geen bevestiging gezien",
      message: run.message ?? "Verstuurd, maar geen bevestiging of foutmelding op de pagina.",
    };
  }
  const wasProblem =
    previous !== undefined &&
    (previous.status === "failed" || (previous.status === "submitted" && previous.submit_outcome === "unconfirmed"));
  if ((run.status === "submitted" || run.status === "passed") && wasProblem) {
    return { kind: "recovered", title: "Weer in orde", message: run.message ?? "De test is weer gelukt." };
  }
  return null;
}

export const ALERT_TONE: Record<AlertKind, Badge["tone"]> = { failed: "bad", unconfirmed: "warn", recovered: "ok" };
const ALERT_EMOJI: Record<AlertKind, string> = { failed: "❌", unconfirmed: "⚠️", recovered: "✅" };

/** Tekst voor Slack (Slack-opmaak: *vet*, <url|tekst>). */
export function slackText(alert: AlertWithDomain, link: string | null): string {
  return [
    `${ALERT_EMOJI[alert.kind]} *${alert.title}*: ${alert.domain}`,
    `Formulier: ${alert.form_url}`,
    `${alert.kind === "recovered" ? "Uitkomst" : "Oorzaak"}: ${alert.message}`,
    link ? `<${link}|Bekijk de test in de Formulier-bewaker>` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Onderwerp en tekst voor een mail. */
export function mailContent(alert: AlertWithDomain, link: string | null): { subject: string; text: string } {
  return {
    subject: `[Formulier-bewaker] ${alert.title}: ${alert.domain}`,
    text: [
      `${alert.title}: ${alert.domain}`,
      "",
      `Formulier: ${alert.form_url}`,
      `${alert.kind === "recovered" ? "Uitkomst" : "Oorzaak"}: ${alert.message}`,
      `Tijd: ${new Date(alert.created_at).toLocaleString("nl-NL")}`,
      link ? `\nBekijk de test (op de computer waar de tool draait): ${link}` : "",
    ].join("\n"),
  };
}
