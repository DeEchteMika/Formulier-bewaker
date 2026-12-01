// De SQLite-database openen en bijwerken naar de nieuwste structuur.

import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { migrations } from "./migrations.ts";

export type Db = Database.Database;

/** Opent (of maakt) de database en voert ontbrekende migraties uit. Gebruik ":memory:" voor tests. */
export function openDatabase(file: string): Db {
  if (file !== ":memory:") {
    mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  db.pragma("journal_mode = WAL"); // veilig lezen terwijl er geschreven wordt
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

/** Voert alle migraties uit die nog niet gedraaid hebben. De versie staat in SQLite's user_version. */
export function migrate(db: Db): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  if (current >= migrations.length) return;

  // Tijdens het ombouwen van een tabel mogen koppelingen tijdelijk niet afgedwongen worden,
  // anders zou het verwijderen van de oude tabel ook de testresultaten wissen.
  db.pragma("foreign_keys = OFF");
  try {
    for (let version = current; version < migrations.length; version++) {
      db.transaction(() => {
        db.exec(migrations[version]!);
        db.pragma(`user_version = ${version + 1}`);
      })();
    }
    const problems = db.pragma("foreign_key_check") as unknown[];
    if (problems.length > 0) throw new Error(`Database-migratie gaf ${problems.length} kapotte koppelingen.`);
  } finally {
    db.pragma("foreign_keys = ON");
  }
}
