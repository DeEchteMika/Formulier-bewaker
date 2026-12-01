// Maakt meldingen aan na een test en verstuurt ze naar Slack en/of mail (als dat is ingesteld).
// Mislukt versturen, dan volgt elke minuut een nieuwe poging (max. 5), zodat een melding
// ook bij een tijdelijke storing ruim binnen 30 minuten aankomt.

import nodemailer from "nodemailer";
import type { Db } from "../db/database.ts";
import { getTestRun } from "../runs/repository.ts";
import type { TestRun } from "../runs/run.ts";
import { type AlertWithDomain, alertForRun, type DeliveryStatus, mailContent, slackText } from "./alert.ts";
import { createAlert, getAlert, listUndelivered, saveDelivery } from "./repository.ts";

export const MAX_ATTEMPTS = 5;

export interface MailSettings {
  host: string;
  port: number;
  user?: string;
  password?: string;
  from: string;
  to: string;
}

/** Iets dat een mail kan versturen (nodemailer-transport, of een nep-versie in tests). */
export interface MailTransport {
  sendMail(message: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
}

export interface NotifierOptions {
  slackWebhookUrl?: string;
  mail?: MailSettings;
  /** Basisadres van het dashboard voor links in meldingen, bijv. http://localhost:3000 */
  dashboardUrl?: string;
  /** Voor tests: eigen mailtransport in plaats van SMTP. */
  mailTransport?: MailTransport;
  log?: (message: string) => void;
}

export interface Notifier {
  /** Na een afgeronde test: maak zo nodig een melding en verstuur hem. */
  handleRun(runId: number): Promise<void>;
  /** Nieuwe pogingen voor meldingen die nog niet verstuurd konden worden. */
  retryPending(): Promise<void>;
  channels: { slack: boolean; mail: boolean };
}

export function createNotifier(db: Db, options: NotifierOptions = {}): Notifier {
  const { slackWebhookUrl, mail, dashboardUrl, log = (m) => console.log(m) } = options;
  const channels = { slack: Boolean(slackWebhookUrl), mail: Boolean(mail) };

  const transport: MailTransport | null =
    options.mailTransport ??
    (mail
      ? nodemailer.createTransport({
          host: mail.host,
          port: mail.port,
          secure: mail.port === 465,
          auth: mail.user ? { user: mail.user, pass: mail.password } : undefined,
        })
      : null);

  async function sendSlack(alert: AlertWithDomain, link: string | null): Promise<void> {
    const response = await fetch(slackWebhookUrl!, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: slackText(alert, link) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Slack gaf HTTP ${response.status}`);
  }

  async function sendMail(alert: AlertWithDomain, link: string | null): Promise<void> {
    const { subject, text } = mailContent(alert, link);
    await transport!.sendMail({ from: mail!.from, to: mail!.to, subject, text });
  }

  const delivering = new Set<number>(); // voorkomt dat dezelfde melding twee keer tegelijk verstuurd wordt

  /** Verstuurt een melding via de kanalen die nog niet gelukt zijn. */
  async function deliver(alert: AlertWithDomain): Promise<void> {
    if (delivering.has(alert.id)) return;
    delivering.add(alert.id);
    try {
      await deliverNow(alert);
    } finally {
      delivering.delete(alert.id);
    }
  }

  async function deliverNow(alert: AlertWithDomain): Promise<void> {
    const link = dashboardUrl && alert.run_id ? `${dashboardUrl}/tests/${alert.run_id}` : null;
    const errors: string[] = [];
    let slack: DeliveryStatus = alert.slack_status;
    let mailStatus: DeliveryStatus = alert.mail_status;

    if (slack === "pending" || slack === "failed") {
      try {
        await sendSlack(alert, link);
        slack = "sent";
      } catch (error) {
        slack = "failed";
        errors.push(`Slack: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (mailStatus === "pending" || mailStatus === "failed") {
      try {
        await sendMail(alert, link);
        mailStatus = "sent";
      } catch (error) {
        mailStatus = "failed";
        errors.push(`Mail: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    saveDelivery(db, alert.id, { slack, mail: mailStatus, error: errors.length ? errors.join(" · ") : null });
    if (errors.length) log(`Melding ${alert.id} (${alert.domain}) kon niet worden verstuurd: ${errors.join(" · ")}`);
  }

  /** De test die vóór deze test op dezelfde site draaide. */
  function previousRun(run: TestRun): TestRun | undefined {
    return db
      .prepare("SELECT * FROM test_runs WHERE site_id = ? AND id < ? AND status != 'running' ORDER BY id DESC LIMIT 1")
      .get(run.site_id, run.id) as TestRun | undefined;
  }

  return {
    channels,
    async handleRun(runId) {
      const run = getTestRun(db, runId);
      if (!run || run.status === "running") return;
      const content = alertForRun(run, previousRun(run));
      if (!content) return;
      const id = createAlert(db, { siteId: run.site_id, runId: run.id, formUrl: run.form_url, ...content }, channels);
      const alert = getAlert(db, id)!;
      log(`[${new Date().toLocaleTimeString("nl-NL")}] Melding: ${alert.title} - ${alert.domain}`);
      if (channels.slack || channels.mail) await deliver(alert);
    },
    async retryPending() {
      for (const alert of listUndelivered(db, MAX_ATTEMPTS)) await deliver(alert);
    },
  };
}
