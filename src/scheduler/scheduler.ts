// De planner: kijkt elke minuut welke sites aan de beurt zijn en start dan een test.
//
// Gemiste tests (computer stond uit of sliep): bij de eerstvolgende controle wordt de gemiste test
// één keer ingehaald, maar alleen als vandaag een testdag is voor die site en er vandaag nog niet getest is.

import type { Db } from "../db/database.ts";
import { runningTestRun, testRunToday } from "../runs/repository.ts";
import type { Trigger } from "../runs/run.ts";
import { listScheduledSites, listSitesWithOneOff, setNextRunAt, setOneOffAt } from "../sites/repository.ts";
import { dayKey, isTestDay, nextRunAt } from "./schedule.ts";

export interface Scheduler {
  /** Eén controleronde: tests starten die aan de beurt zijn en ontbrekende testmomenten berekenen. */
  tick(now?: Date): void;
  start(): void;
  stop(): void;
}

export interface SchedulerOptions {
  startTest: (siteId: number, trigger: Trigger, scheduledFor: string) => number;
  intervalMs?: number;
  random?: () => number;
  log?: (message: string) => void;
}

const timeLabel = (date: Date) =>
  date.toLocaleString("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function createScheduler(db: Db, options: SchedulerOptions): Scheduler {
  const { startTest, intervalMs = 60_000, random, log = (m) => console.log(m) } = options;
  let timer: NodeJS.Timeout | null = null;

  function tick(now = new Date()): void {
    const stamp = `[${now.toLocaleTimeString("nl-NL")}]`;

    // Losse, ingeplande tests ("Test inplannen"). Expliciet gekozen, dus ook bij "alleen handmatig" en
    // ook als hij gemist is (dan bij de volgende start ingehaald).
    for (const site of listSitesWithOneOff(db)) {
      const planned = new Date(site.one_off_at!);
      if (planned > now || runningTestRun(db, site.id)) continue;
      startTest(site.id, "manual", planned.toISOString());
      setOneOffAt(db, site.id, null);
      const late = now.getTime() - planned.getTime() > 15 * 60_000;
      log(`${stamp} Planner ${site.domain}: ingeplande test van ${timeLabel(planned)} ${late ? "wordt ingehaald" : "gestart"}.`);
    }

    for (const site of listScheduledSites(db)) {
      if (runningTestRun(db, site.id)) continue;
      const testedToday = testRunToday(db, site.id, now) !== undefined;

      // Nog geen testmoment (nieuwe of gewijzigde site): berekenen.
      if (!site.next_run_at) {
        const next = nextRunAt(site, now, { testedToday, random });
        setNextRunAt(db, site.id, next);
        continue;
      }

      const planned = new Date(site.next_run_at);
      if (planned > now) continue; // nog niet aan de beurt

      // Aan de beurt (of gemist). Max. 1 test per dag: is er vandaag al getest, of staat er vandaag een losse
      // test ingepland, dan door naar het volgende moment.
      const oneOffToday = site.one_off_at !== null && dayKey(new Date(site.one_off_at)) === dayKey(now);
      if (testedToday || oneOffToday) {
        setNextRunAt(db, site.id, nextRunAt(site, now, { testedToday: true, random }));
        continue;
      }

      const missedEarlierDay = dayKey(planned) < dayKey(now);
      if (missedEarlierDay && !isTestDay(now, site.frequency)) {
        // Gemist, maar vandaag is geen testdag (bijv. weekend): niet inhalen, gewoon het volgende moment plannen.
        const next = nextRunAt(site, now, { testedToday: false, random });
        setNextRunAt(db, site.id, next);
        log(`${stamp} Planner ${site.domain}: test van ${timeLabel(planned)} gemist; vandaag geen testdag. Volgende: ${next ? timeLabel(next) : "-"}.`);
        continue;
      }

      const late = now.getTime() - planned.getTime() > 15 * 60_000;
      startTest(site.id, "scheduled", planned.toISOString());
      const next = nextRunAt(site, now, { testedToday: true, random });
      setNextRunAt(db, site.id, next);
      log(
        `${stamp} Planner ${site.domain}: ${late ? `gemiste test van ${timeLabel(planned)} wordt ingehaald` : "geplande test gestart"}. ` +
          `Volgende: ${next ? timeLabel(next) : "-"}.`,
      );
    }
  }

  return {
    tick,
    start() {
      tick();
      timer = setInterval(() => {
        try {
          tick();
        } catch (error) {
          console.error("Planner liep vast:", error);
        }
      }, intervalMs);
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
