import { beforeEach, describe, expect, it } from "vitest";
import { createNotifier } from "../src/alerts/notifier.ts";
import { listAlerts } from "../src/alerts/repository.ts";
import { type Db, openDatabase } from "../src/db/database.ts";
import { createMailChecker, mailCheckSummary, mailDeadline } from "../src/mail/mail-checker.ts";
import type { Mailbox } from "../src/mail/mailbox.ts";
import { createTestRun, getTestRun } from "../src/runs/repository.ts";
import { formatDuration, mailLabel, runBadge } from "../src/runs/run.ts";
import { createSite } from "../src/sites/repository.ts";

// Nagebootste testmailbox: houdt bij welke codes "binnen" zijn, en kan onbereikbaar zijn.
class FakeMailbox implements Mailbox {
  label = "test@voorbeeld.nl op mail.voorbeeld.nl";
  messages = new Map<string, Date>();
  down = false;
  searches: { codes: string[]; since: Date }[] = [];
  async findCodes(codes: string[], since: Date) {
    this.searches.push({ codes, since });
    if (this.down) throw new Error("Connection refused");
    const found = new Map<string, Date>();
    for (const code of codes) {
      const at = this.messages.get(code);
      if (at && at >= since) found.set(code, at);
    }
    return found;
  }
}

const t0 = new Date(2026, 11, 1, 10, 0, 0); // verstuurd om 10:00
const min = (m: number, s = 0) => new Date(t0.getTime() + m * 60_000 + s * 1000);

let db: Db;
let mailbox: FakeMailbox;
let siteId: number;

beforeEach(() => {
  db = openDatabase(":memory:");
  mailbox = new FakeMailbox();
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

/** Een verstuurde test die op de mail wacht. */
function waitingRun(): { id: number; code: string } {
  const run = createTestRun(db, siteId, "scheduled", "https://voorbeeld.nl/contact/", t0);
  db.prepare(
    "UPDATE test_runs SET status = 'waiting_for_mail', submit_outcome = 'confirmed', submitted_at = ?, message = 'Verstuurd.' WHERE id = ?",
  ).run(t0.toISOString(), run.id);
  return { id: run.id, code: run.test_code };
}

describe("mailcontrole", () => {
  it("mail binnen 15 minuten → geslaagd, met de tijd tot ontvangst", async () => {
    const run = waitingRun();
    const checker = createMailChecker(db, mailbox, { log: () => {} });

    await checker.tick(min(1));
    expect(getTestRun(db, run.id)!.status).toBe("waiting_for_mail");

    mailbox.messages.set(run.code, min(1, 20));
    await checker.tick(min(2));
    const done = getTestRun(db, run.id)!;
    expect(done.status).toBe("passed");
    expect(runBadge(done).label).toBe("Geslaagd");
    expect(mailLabel(done)).toBe("Ontvangen na 1 min 20 s");
  });

  it("geen mail na 15 minuten → mislukt, met oorzaak en melding", async () => {
    const run = waitingRun();
    const notifier = createNotifier(db, { log: () => {} });
    const checker = createMailChecker(db, mailbox, { log: () => {}, onFinished: (id) => notifier.handleRun(id) });

    await checker.tick(min(14, 59));
    expect(getTestRun(db, run.id)!.status).toBe("waiting_for_mail");

    await checker.tick(min(15, 1));
    const done = getTestRun(db, run.id)!;
    expect(done).toMatchObject({ status: "failed", failed_step: "mail" });
    expect(done.message).toBe(`Verstuurd, maar binnen 15 minuten geen mail met ${run.code} ontvangen in de testmailbox.`);
    expect(mailLabel(done)).toBe("Niet ontvangen");
    expect(listAlerts(db)[0]).toMatchObject({ title: "Test mislukt", message: done.message });
  });

  it("tool stond uit: bij de volgende ronde alsnog gevonden (op tijd) → geslaagd", async () => {
    const run = waitingRun();
    mailbox.messages.set(run.code, min(3));
    await createMailChecker(db, mailbox, { log: () => {} }).tick(min(45)); // 45 min later weer aan
    expect(getTestRun(db, run.id)!.status).toBe("passed");
  });

  it("mail kwam te laat binnen → mislukt", async () => {
    const run = waitingRun();
    mailbox.messages.set(run.code, min(25));
    await createMailChecker(db, mailbox, { log: () => {} }).tick(min(30));
    const done = getTestRun(db, run.id)!;
    expect(done.status).toBe("failed");
    expect(done.message).toMatch(/te laat binnen: na 25 min/);
    expect(mailLabel(done)).toBe("Te laat na 25 min");
  });

  it("testmailbox onbereikbaar: blijft wachten, en meldt na 15 minuten de echte oorzaak", async () => {
    const run = waitingRun();
    mailbox.down = true;
    const checker = createMailChecker(db, mailbox, { log: () => {} });
    await checker.tick(min(5));
    expect(getTestRun(db, run.id)!.status).toBe("waiting_for_mail");
    await checker.tick(min(16));
    expect(getTestRun(db, run.id)!.message).toMatch(/testmailbox kon niet worden gecontroleerd \(Connection refused\)/);
  });

  it("zoekt alle wachtende codes in één keer, vanaf vlak voor het versturen", async () => {
    const a = waitingRun();
    const b = waitingRun();
    await createMailChecker(db, mailbox, { log: () => {} }).tick(min(1));
    expect(mailbox.searches).toHaveLength(1);
    expect(mailbox.searches[0]!.codes).toEqual([a.code, b.code]);
    expect(mailbox.searches[0]!.since.getTime()).toBeLessThan(t0.getTime());
  });

  it("doet niets (en maakt geen verbinding) als er niets wacht", async () => {
    await createMailChecker(db, mailbox, { log: () => {} }).tick(min(1));
    expect(mailbox.searches).toHaveLength(0);
  });

  it("'weer in orde' na een eerdere test zonder mail", async () => {
    const notifier = createNotifier(db, { log: () => {} });
    const checker = createMailChecker(db, mailbox, { log: () => {}, onFinished: (id) => notifier.handleRun(id) });
    waitingRun();
    await checker.tick(min(16)); // mislukt: geen mail
    const second = waitingRun();
    mailbox.messages.set(second.code, min(1));
    await checker.tick(min(2));
    expect(listAlerts(db).map((a) => a.kind)).toEqual(["recovered", "failed"]);
  });
});

describe("stand van de mailcontrole", () => {
  it("onthoudt de laatste controle, ook als die mislukt", async () => {
    const checker = createMailChecker(db, mailbox, { log: () => {} });
    expect(checker.status()).toEqual({ lastCheckAt: null, error: null });

    waitingRun();
    await checker.tick(min(1));
    expect(checker.status()).toEqual({ lastCheckAt: min(1), error: null });

    mailbox.down = true;
    await checker.tick(min(2));
    expect(checker.status()).toEqual({ lastCheckAt: min(2), error: "Connection refused" });
  });

  it("korte tekst voor de linkerbalk", () => {
    expect(mailCheckSummary(null, 1)).toMatchObject({ tone: "off", text: "Mailcontrole: uit" });
    expect(mailCheckSummary({ lastCheckAt: min(1), error: null }, 0).text).toBe("Mailcontrole: aan, niets om te controleren");
    expect(mailCheckSummary({ lastCheckAt: null, error: null }, 1)).toMatchObject({ tone: "busy" });
    expect(mailCheckSummary({ lastCheckAt: min(1, 5), error: null }, 1)).toMatchObject({
      tone: "ok",
      text: "Mailbox gecontroleerd om 10:01:05",
    });
    expect(mailCheckSummary({ lastCheckAt: min(1, 5), error: "Login failed" }, 1)).toMatchObject({
      tone: "bad",
      text: "Mailbox: controle mislukt om 10:01:05",
      detail: "Login failed",
    });
  });

  it("uiterste tijd = verstuurd + 15 minuten", () => {
    expect(mailDeadline({ submitted_at: t0.toISOString(), started_at: t0.toISOString() })).toEqual(min(15));
  });
});

describe("formatDuration", () => {
  it("leesbare duur", () => {
    expect(formatDuration(45_000)).toBe("45 s");
    expect(formatDuration(80_000)).toBe("1 min 20 s");
    expect(formatDuration(16 * 60_000 + 5_000)).toBe("16 min");
  });
});
