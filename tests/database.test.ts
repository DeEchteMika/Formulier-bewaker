import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrate, openDatabase } from "../src/db/database.ts";
import { migrations } from "../src/db/migrations.ts";

describe("database", () => {
  it("maakt de tabellen aan en zet de versie", () => {
    const db = openDatabase(":memory:");
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => (row as { name: string }).name);
    expect(tables).toEqual(["alerts", "sites", "test_runs"]);
    expect(db.pragma("user_version", { simple: true })).toBe(migrations.length);
  });

  it("kan migraties veilig opnieuw draaien", () => {
    const db = openDatabase(":memory:");
    expect(() => migrate(db)).not.toThrow();
  });

  it("gebruikt standaardinstellingen voor een nieuwe site", () => {
    const db = openDatabase(":memory:");
    db.prepare("INSERT INTO sites (domain) VALUES (?)").run("voorbeeld.nl");
    const site = db.prepare("SELECT * FROM sites").get() as Record<string, unknown>;
    expect(site).toMatchObject({
      domain: "voorbeeld.nl",
      form_url: null,
      enabled: 1,
      schedule_type: "window",
      window_start: "09:00",
      window_end: "17:00",
      frequency: "weekdays",
    });
  });

  it("migratie 3 behoudt bestaande sites en testresultaten", () => {
    // Database op versie 2 (vóór "alleen handmatig"), met gegevens.
    const db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    db.exec(migrations[0]!);
    db.exec(migrations[1]!);
    db.pragma("user_version = 2");
    db.prepare("INSERT INTO sites (domain, check_status) VALUES ('oud.nl', 'no_form')").run();
    db.prepare("INSERT INTO test_runs (site_id, test_code, form_url, started_at) VALUES (1, 'T', 'u', 'nu')").run();

    migrate(db);

    expect(db.prepare("SELECT domain, check_status FROM sites").get()).toEqual({
      domain: "oud.nl",
      check_status: "no_form",
    });
    expect((db.prepare("SELECT COUNT(*) AS n FROM test_runs").get() as { n: number }).n).toBe(1);
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);

    // 'manual' is nu toegestaan, en verwijderen neemt testresultaten nog steeds mee.
    db.prepare("UPDATE sites SET frequency = 'manual'").run();
    db.prepare("DELETE FROM sites").run();
    expect((db.prepare("SELECT COUNT(*) AS n FROM test_runs").get() as { n: number }).n).toBe(0);
  });

  it("weigert een onbekende frequentie", () => {
    const db = openDatabase(":memory:");
    expect(() => db.prepare("INSERT INTO sites (domain, frequency) VALUES ('x.nl', 'wekelijks')").run()).toThrow();
  });

  it("verwijdert testresultaten samen met de site", () => {
    const db = openDatabase(":memory:");
    const { lastInsertRowid } = db.prepare("INSERT INTO sites (domain) VALUES (?)").run("voorbeeld.nl");
    db.prepare(
      "INSERT INTO test_runs (site_id, test_code, form_url, started_at) VALUES (?, ?, ?, ?)",
    ).run(lastInsertRowid, "PDK-FORMTEST-2026-12-01", "https://voorbeeld.nl/contact/", "2026-12-01T10:00:00Z");
    db.prepare("DELETE FROM sites").run();
    expect((db.prepare("SELECT COUNT(*) AS n FROM test_runs").get() as { n: number }).n).toBe(0);
  });
});
