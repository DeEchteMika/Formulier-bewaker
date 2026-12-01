import { describe, expect, it } from "vitest";
import { dayCells, daySummary, lastDays } from "../src/runs/run.ts";
import { formatWhen } from "../src/sites/site.ts";

const now = new Date(2026, 11, 1, 15, 0); // 1 december 2026, 15:00 lokale tijd

describe("30-dagenhistorie", () => {
  it("geeft de laatste 30 dagen t/m vandaag, oudste eerst", () => {
    const days = lastDays(30, now);
    expect(days).toHaveLength(30);
    expect(days.at(-1)!.key).toBe("2026-12-01");
    expect(days[0]!.key).toBe("2026-11-02");
  });

  it("kleurt elke dag naar de uitkomst van de test van die dag", () => {
    const days = lastDays(3, now);
    const perDay = new Map([
      ["2026-11-29", { status: "submitted" as const, submit_outcome: "confirmed" as const }],
      ["2026-12-01", { status: "failed" as const, submit_outcome: "rejected" as const }],
    ]);
    const cells = dayCells(days, perDay);
    expect(cells.map((c) => c.tone)).toEqual(["ok", "none", "bad"]);
    expect(cells[1]!.title).toMatch(/geen test$/);
    expect(daySummary(cells)).toBe("3 dagen: 1 gelukt, 1 mislukt, 1 dagen zonder test");
  });
});

describe("formatWhen", () => {
  it("toont vandaag, gisteren en oudere datums kort", () => {
    expect(formatWhen(new Date(2026, 11, 1, 14, 55).toISOString(), now)).toBe("Vandaag 14:55");
    expect(formatWhen(new Date(2026, 10, 30, 9, 5).toISOString(), now)).toBe("Gisteren 09:05");
    expect(formatWhen(new Date(2026, 10, 28, 10, 12).toISOString(), now)).toBe("28 nov 10:12");
    expect(formatWhen(new Date(2025, 10, 28, 10, 12).toISOString(), now)).toBe("28 nov 2025");
  });
});
