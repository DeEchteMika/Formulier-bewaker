// Berekent wanneer een site de volgende keer getest wordt. Puur rekenwerk, zonder database: goed te testen.
// Alle tijden zijn de lokale tijd van deze computer.

import type { Frequency, Site } from "../sites/site.ts";

export type ScheduleSettings = Pick<
  Site,
  "enabled" | "frequency" | "schedule_type" | "fixed_time" | "window_start" | "window_end"
>;

/** Mag er op deze dag getest worden? Werkdagen = maandag t/m vrijdag. */
export function isTestDay(date: Date, frequency: Frequency): boolean {
  if (frequency === "manual") return false;
  if (frequency === "daily") return true;
  const day = date.getDay(); // 0 = zondag, 6 = zaterdag
  return day >= 1 && day <= 5;
}

/** Lokale datum als "JJJJ-MM-DD". */
export function dayKey(date: Date): string {
  return date.toLocaleDateString("sv-SE");
}

function atTime(day: Date, hhmm: string): Date {
  const [hours, minutes] = hhmm.split(":").map(Number);
  const result = new Date(day);
  result.setHours(hours!, minutes!, 0, 0);
  return result;
}

/**
 * Het testmoment op een bepaalde dag, of null als dat er die dag niet (meer) is.
 * `notBefore` = nu (alleen voor vandaag): een moment dat al voorbij is, telt niet.
 */
function momentOnDay(site: ScheduleSettings, day: Date, notBefore: Date | null, random: () => number): Date | null {
  if (site.schedule_type === "fixed") {
    if (!site.fixed_time) return null;
    const moment = atTime(day, site.fixed_time);
    return notBefore && moment <= notBefore ? null : moment;
  }

  // Willekeurige minuut binnen het tijdvak (vanaf nu, als het tijdvak vandaag al begonnen is).
  const start = atTime(day, site.window_start);
  const end = atTime(day, site.window_end);
  let from = start;
  if (notBefore && notBefore >= start) {
    from = new Date(notBefore);
    from.setSeconds(0, 0);
    from.setMinutes(from.getMinutes() + 1);
  }
  const minutes = Math.floor((end.getTime() - from.getTime()) / 60_000);
  if (minutes <= 0) return null;
  const moment = new Date(from);
  moment.setMinutes(moment.getMinutes() + Math.floor(random() * minutes));
  return moment;
}

/**
 * Het volgende testmoment na `now`, of null als de site niet automatisch getest wordt
 * (uitgeschakeld of "alleen handmatig"). Is er vandaag al getest, dan begint het zoeken morgen.
 */
export function nextRunAt(
  site: ScheduleSettings,
  now: Date,
  options: { testedToday: boolean; random?: () => number },
): Date | null {
  if (!site.enabled || site.frequency === "manual") return null;
  const random = options.random ?? Math.random;

  for (let offset = 0; offset <= 7; offset++) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + offset);
    if (!isTestDay(day, site.frequency)) continue;
    if (offset === 0 && options.testedToday) continue;
    const moment = momentOnDay(site, day, offset === 0 ? now : null, random);
    if (moment) return moment;
  }
  return null;
}
