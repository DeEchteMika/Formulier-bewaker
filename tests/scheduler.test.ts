import { beforeEach, describe, expect, it } from "vitest";
import { type Db, openDatabase } from "../src/db/database.ts";
import { createTestRun, listTestRuns } from "../src/runs/repository.ts";
import { triggerLabel } from "../src/runs/run.ts";
import { createScheduler, type Scheduler } from "../src/scheduler/scheduler.ts";
import { createSite, getSite, setNextRunAt, setOneOffAt } from "../src/sites/repository.ts";

// Lokale tijden. 30 nov 2026 = maandag, 27 nov = vrijdag, 28 nov = zaterdag.
const at = (day: number, month: number, h: number, m = 0) => new Date(2026, month - 1, day, h, m);
const fmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("sv-SE").slice(0, 16) : null);

let db: Db;
let scheduler: Scheduler;
let siteId: number;
let current: Date;
const started: { siteId: number; scheduledFor: string; at: Date }[] = [];
const logs: string[] = [];

beforeEach(() => {
  db = openDatabase(":memory:");
  started.length = 0;
  logs.length = 0;
  siteId = createSite(db, {
    domain: "voorbeeld.nl",
    formUrl: null,
    enabled: true,
    scheduleType: "fixed",
    fixedTime: "10:00",
    windowStart: "09:00",
    windowEnd: "17:00",
    frequency: "weekdays",
  });
  scheduler = createScheduler(db, {
    // Zoals de echte testrunner: legt een test vast (op de "huidige" tijd van de test).
    startTest: (id, trigger, scheduledFor) => {
      started.push({ siteId: id, scheduledFor, at: current });
      return createTestRun(db, id, trigger, "https://voorbeeld.nl/contact/", current, scheduledFor).id;
    },
    log: (message) => logs.push(message),
  });
});

const tick = (now: Date) => {
  current = now;
  scheduler.tick(now);
};

describe("planner", () => {
  it("berekent eerst het testmoment en start de test als het zover is", () => {
    tick(at(30, 11, 9));
    expect(fmt(getSite(db, siteId)!.next_run_at)).toBe("2026-11-30 10:00");
    expect(started).toHaveLength(0);

    tick(at(30, 11, 9, 59));
    expect(started).toHaveLength(0);

    tick(at(30, 11, 10, 0));
    expect(started).toHaveLength(1);
    expect(fmt(started[0]!.scheduledFor)).toBe("2026-11-30 10:00");
    expect(fmt(getSite(db, siteId)!.next_run_at)).toBe("2026-12-01 10:00");
    expect(triggerLabel(listTestRuns(db, { siteId })[0]!)).toBe("Gepland");
  });

  it("haalt een gemiste test één keer in bij het opstarten op een testdag", () => {
    setNextRunAt(db, siteId, at(27, 11, 10)); // vrijdag gepland, computer stond uit
    tick(at(30, 11, 8, 30)); // maandagochtend opgestart
    expect(started).toHaveLength(1);
    expect(logs[0]).toMatch(/gemiste test van .* wordt ingehaald/);
    expect(fmt(getSite(db, siteId)!.next_run_at)).toBe("2026-12-01 10:00"); // vandaag al getest → morgen

    tick(at(30, 11, 10, 0)); // het normale moment van vandaag: niet nóg een test
    expect(started).toHaveLength(1);

    const run = listTestRuns(db, { siteId, days: 3650 })[0]!;
    expect(triggerLabel(run)).toBe("Gepland (ingehaald)");
  });

  it("haalt een gemiste test niet in op een dag die geen testdag is", () => {
    setNextRunAt(db, siteId, at(27, 11, 10)); // vrijdag gemist
    tick(at(28, 11, 9)); // zaterdag opgestart
    expect(started).toHaveLength(0);
    expect(fmt(getSite(db, siteId)!.next_run_at)).toBe("2026-11-30 10:00");
    expect(logs[0]).toMatch(/gemist; vandaag geen testdag/);
  });

  it("slaat de geplande test over als er vandaag al handmatig getest is (max. 1 per dag)", () => {
    tick(at(30, 11, 9));
    current = at(30, 11, 9, 30);
    const manual = createTestRun(db, siteId, "manual", "https://voorbeeld.nl/contact/", current);

    // Loopt de handmatige test nog, dan wacht de planner.
    tick(at(30, 11, 10, 0));
    expect(started).toHaveLength(0);
    expect(fmt(getSite(db, siteId)!.next_run_at)).toBe("2026-11-30 10:00");

    // Klaar: dan schuift de geplande test door naar morgen.
    db.prepare("UPDATE test_runs SET status = 'submitted' WHERE id = ?").run(manual.id);
    tick(at(30, 11, 10, 1));
    expect(started).toHaveLength(0);
    expect(fmt(getSite(db, siteId)!.next_run_at)).toBe("2026-12-01 10:00");
  });

  it("voert een losse, ingeplande test uit, ook bij 'alleen handmatig'", () => {
    db.prepare("UPDATE sites SET frequency = 'manual'").run();
    setOneOffAt(db, siteId, at(30, 11, 14, 30));
    tick(at(30, 11, 14, 29));
    expect(started).toHaveLength(0);

    tick(at(30, 11, 14, 30));
    expect(started).toHaveLength(1);
    expect(getSite(db, siteId)!.one_off_at).toBeNull();
    const run = listTestRuns(db, { siteId, days: 3650 })[0]!;
    expect(run.triggered_by).toBe("manual");
    expect(triggerLabel(run)).toBe("Ingepland");
  });

  it("haalt een gemiste losse test in en toont dat", () => {
    setOneOffAt(db, siteId, at(28, 11, 11)); // zaterdag ingepland, computer stond uit
    tick(at(30, 11, 8));
    expect(started).toHaveLength(1);
    expect(triggerLabel(listTestRuns(db, { siteId, days: 3650 })[0]!)).toBe("Ingepland (ingehaald)");
  });

  it("slaat de vaste test over op een dag met een ingeplande losse test (max. 1 per dag)", () => {
    tick(at(30, 11, 9)); // vaste test om 10:00
    setOneOffAt(db, siteId, at(30, 11, 15));
    tick(at(30, 11, 10, 0));
    expect(started).toHaveLength(0);
    expect(fmt(getSite(db, siteId)!.next_run_at)).toBe("2026-12-01 10:00");
    tick(at(30, 11, 15, 0));
    expect(started).toHaveLength(1);
  });

  it("plant niets voor uitgeschakelde of handmatige sites", () => {
    db.prepare("UPDATE sites SET frequency = 'manual'").run();
    tick(at(30, 11, 10));
    expect(getSite(db, siteId)!.next_run_at).toBeNull();
    expect(started).toHaveLength(0);
  });
});
