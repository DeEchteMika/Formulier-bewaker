import { describe, expect, it } from "vitest";
import { isTestDay, nextRunAt, type ScheduleSettings } from "../src/scheduler/schedule.ts";

// Lokale tijden. 30 nov 2026 = maandag, 27 nov = vrijdag, 28 nov = zaterdag.
const at = (day: number, month: number, h: number, m = 0) => new Date(2026, month - 1, day, h, m);
const fmt = (d: Date | null) => (d ? d.toLocaleString("sv-SE").slice(0, 16) : null);

const window: ScheduleSettings = {
  enabled: 1,
  frequency: "weekdays",
  schedule_type: "window",
  fixed_time: null,
  window_start: "09:00",
  window_end: "17:00",
};
const fixed: ScheduleSettings = { ...window, schedule_type: "fixed", fixed_time: "13:15" };
const first = () => 0;
const last = () => 0.9999;

describe("isTestDay", () => {
  it("werkdagen = maandag t/m vrijdag", () => {
    expect(isTestDay(at(30, 11, 12), "weekdays")).toBe(true);
    expect(isTestDay(at(28, 11, 12), "weekdays")).toBe(false);
    expect(isTestDay(at(28, 11, 12), "daily")).toBe(true);
    expect(isTestDay(at(30, 11, 12), "manual")).toBe(false);
  });
});

describe("nextRunAt: tijdvak", () => {
  it("kiest een willekeurige minuut binnen het tijdvak", () => {
    expect(fmt(nextRunAt(window, at(30, 11, 8), { testedToday: false, random: first }))).toBe("2026-11-30 09:00");
    expect(fmt(nextRunAt(window, at(30, 11, 8), { testedToday: false, random: last }))).toBe("2026-11-30 16:59");
  });

  it("begint niet in het verleden als het tijdvak al bezig is", () => {
    expect(fmt(nextRunAt(window, at(30, 11, 12, 30), { testedToday: false, random: first }))).toBe("2026-11-30 12:31");
  });

  it("na het tijdvak: de volgende werkdag", () => {
    expect(fmt(nextRunAt(window, at(30, 11, 18), { testedToday: false, random: first }))).toBe("2026-12-01 09:00");
  });

  it("vrijdagavond: pas maandag weer (werkdagen)", () => {
    expect(fmt(nextRunAt(window, at(27, 11, 18), { testedToday: false, random: first }))).toBe("2026-11-30 09:00");
  });

  it("dagelijks: ook in het weekend", () => {
    const daily = { ...window, frequency: "daily" as const };
    expect(fmt(nextRunAt(daily, at(27, 11, 18), { testedToday: false, random: first }))).toBe("2026-11-28 09:00");
  });

  it("vandaag al getest: morgen pas (max. 1 per dag)", () => {
    expect(fmt(nextRunAt(window, at(30, 11, 8), { testedToday: true, random: first }))).toBe("2026-12-01 09:00");
  });
});

describe("nextRunAt: vast tijdstip", () => {
  it("vandaag als het tijdstip nog moet komen, anders de volgende testdag", () => {
    expect(fmt(nextRunAt(fixed, at(30, 11, 13), { testedToday: false }))).toBe("2026-11-30 13:15");
    expect(fmt(nextRunAt(fixed, at(30, 11, 13, 20), { testedToday: false }))).toBe("2026-12-01 13:15");
  });
});

describe("nextRunAt: geen planning", () => {
  it("uitgeschakeld of alleen handmatig", () => {
    expect(nextRunAt({ ...window, enabled: 0 }, at(30, 11, 8), { testedToday: false })).toBeNull();
    expect(nextRunAt({ ...window, frequency: "manual" }, at(30, 11, 8), { testedToday: false })).toBeNull();
  });
});
