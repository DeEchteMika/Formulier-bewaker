import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { alertForRun } from "../src/alerts/alert.ts";
import { createNotifier, type MailTransport, MAX_ATTEMPTS } from "../src/alerts/notifier.ts";
import { countUnread, listAlerts, markAllRead } from "../src/alerts/repository.ts";
import { type Db, openDatabase } from "../src/db/database.ts";
import { createTestRun } from "../src/runs/repository.ts";
import { createSite } from "../src/sites/repository.ts";

// Nagebootste Slack: onthoudt wat er binnenkomt, en kan tijdelijk "stuk" zijn.
let slack: Server;
let slackUrl: string;
let slackDown = false;
const slackMessages: string[] = [];

beforeAll(async () => {
  slack = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      if (slackDown) return response.writeHead(500).end("stuk");
      slackMessages.push(JSON.parse(body).text);
      response.writeHead(200).end("ok");
    });
  });
  await new Promise<void>((resolve) => slack.listen(0, "127.0.0.1", resolve));
  slackUrl = `http://127.0.0.1:${(slack.address() as AddressInfo).port}/webhook`;
});
afterAll(() => {
  slack.close();
});

let db: Db;
let siteId: number;
const mails: { subject: string; text: string; to: string }[] = [];
const fakeMail: MailTransport = {
  async sendMail(message) {
    mails.push(message);
  },
};

beforeEach(() => {
  db = openDatabase(":memory:");
  slackMessages.length = 0;
  mails.length = 0;
  slackDown = false;
  siteId = createSite(db, {
    domain: "voorbeeld.nl",
    formUrl: null,
    enabled: true,
    scheduleType: "window",
    fixedTime: null,
    windowStart: "09:00",
    windowEnd: "17:00",
    frequency: "weekdays",
  });
});

/** Maakt een afgeronde test aan. */
function finishedRun(status: "failed" | "submitted", outcome: string, message: string): number {
  const run = createTestRun(db, siteId, "scheduled", "https://voorbeeld.nl/contact/");
  db.prepare("UPDATE test_runs SET status = ?, submit_outcome = ?, message = ? WHERE id = ?").run(status, outcome, message, run.id);
  return run.id;
}

describe("alertForRun", () => {
  const ok = { status: "submitted" as const, submit_outcome: "confirmed" as const, message: "Verstuurd." };
  const failed = { status: "failed" as const, submit_outcome: "rejected" as const, message: "E-mail ongeldig." };

  it("mislukt → melding met de oorzaak", () => {
    expect(alertForRun(failed, ok)).toEqual({ kind: "failed", title: "Test mislukt", message: "E-mail ongeldig." });
  });
  it("geen bevestiging → waarschuwing", () => {
    expect(alertForRun({ ...ok, submit_outcome: "unconfirmed" }, ok)?.kind).toBe("unconfirmed");
  });
  it("gelukt na een probleem → weer in orde", () => {
    expect(alertForRun(ok, failed)?.kind).toBe("recovered");
  });
  it("gelukt na gelukt → geen melding", () => {
    expect(alertForRun(ok, ok)).toBeNull();
    expect(alertForRun(ok, undefined)).toBeNull();
  });
});

describe("notifier", () => {
  it("zonder Slack/mail: melding alleen in het dashboard", async () => {
    const notifier = createNotifier(db, { log: () => {} });
    await notifier.handleRun(finishedRun("failed", "rejected", "E-mail ongeldig."));
    const [alert] = listAlerts(db);
    expect(alert).toMatchObject({ title: "Test mislukt", domain: "voorbeeld.nl", slack_status: "off", mail_status: "off" });
    expect(countUnread(db)).toBe(1);
    markAllRead(db);
    expect(countUnread(db)).toBe(0);
  });

  it("verstuurt naar Slack en mail met site, formulier en oorzaak", async () => {
    const notifier = createNotifier(db, {
      slackWebhookUrl: slackUrl,
      mail: { host: "x", port: 587, from: "bewaker@pdk.nl", to: "team@pdk.nl" },
      mailTransport: fakeMail,
      dashboardUrl: "http://localhost:3000",
      log: () => {},
    });
    const runId = finishedRun("failed", "rejected", "E-mailadres: The email address entered is invalid.");
    await notifier.handleRun(runId);

    expect(slackMessages).toHaveLength(1);
    expect(slackMessages[0]).toContain("*Test mislukt*: voorbeeld.nl");
    expect(slackMessages[0]).toContain("Formulier: https://voorbeeld.nl/contact/");
    expect(slackMessages[0]).toContain("Oorzaak: E-mailadres: The email address entered is invalid.");
    expect(slackMessages[0]).toContain(`http://localhost:3000/tests/${runId}`);

    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "team@pdk.nl", subject: "[Formulier-bewaker] Test mislukt: voorbeeld.nl" });
    expect(mails[0]!.text).toContain("Formulier: https://voorbeeld.nl/contact/");

    expect(listAlerts(db)[0]).toMatchObject({ slack_status: "sent", mail_status: "sent", attempts: 1 });
  });

  it("probeert opnieuw als Slack tijdelijk stuk is, en stopt na het maximum", async () => {
    const notifier = createNotifier(db, { slackWebhookUrl: slackUrl, log: () => {} });
    slackDown = true;
    await notifier.handleRun(finishedRun("failed", "rejected", "Fout."));
    expect(listAlerts(db)[0]).toMatchObject({ slack_status: "failed", attempts: 1 });
    expect(listAlerts(db)[0]!.last_error).toMatch(/Slack gaf HTTP 500/);

    slackDown = false;
    await notifier.retryPending();
    expect(listAlerts(db)[0]).toMatchObject({ slack_status: "sent", attempts: 2, last_error: null });
    expect(slackMessages).toHaveLength(1);

    await notifier.retryPending(); // al verstuurd: niet nog eens
    expect(slackMessages).toHaveLength(1);

    // Blijft het stuk, dan stopt het na MAX_ATTEMPTS pogingen.
    slackDown = true;
    await notifier.handleRun(finishedRun("failed", "rejected", "Fout 2."));
    for (let i = 0; i < MAX_ATTEMPTS + 2; i++) await notifier.retryPending();
    expect(listAlerts(db)[0]).toMatchObject({ slack_status: "failed", attempts: MAX_ATTEMPTS });
  });

  it("meldt 'weer in orde' na een probleem, en niets bij een normale geslaagde test", async () => {
    const notifier = createNotifier(db, { log: () => {} });
    await notifier.handleRun(finishedRun("submitted", "confirmed", "Verstuurd."));
    expect(listAlerts(db)).toHaveLength(0);
    await notifier.handleRun(finishedRun("failed", "rejected", "Fout."));
    await notifier.handleRun(finishedRun("submitted", "confirmed", "Verstuurd."));
    expect(listAlerts(db).map((a) => a.kind)).toEqual(["recovered", "failed"]);
  });
});
