// Databasestructuur. Elke migratie draait precies één keer, in volgorde.
// Bestaande migraties nooit aanpassen: voeg een nieuwe toe onderaan de lijst.

export const migrations: string[] = [
  // 1: sites en testresultaten
  `
  CREATE TABLE sites (
    id              INTEGER PRIMARY KEY,
    domain          TEXT    NOT NULL UNIQUE,
    form_url        TEXT,                                  -- NULL = https://[domain]/contact/
    enabled         INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    schedule_type   TEXT    NOT NULL DEFAULT 'window' CHECK (schedule_type IN ('fixed', 'window')),
    fixed_time      TEXT,                                  -- 'HH:MM', bij schedule_type = 'fixed'
    window_start    TEXT    NOT NULL DEFAULT '09:00',      -- 'HH:MM', bij schedule_type = 'window'
    window_end      TEXT    NOT NULL DEFAULT '17:00',
    frequency       TEXT    NOT NULL DEFAULT 'weekdays' CHECK (frequency IN ('daily', 'weekdays')),
    next_run_at     TEXT,                                  -- ISO-tijd van de volgende geplande test
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE test_runs (
    id                INTEGER PRIMARY KEY,
    site_id           INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    test_code         TEXT    NOT NULL,                    -- bijv. PDK-FORMTEST-2026-12-01
    form_url          TEXT    NOT NULL,                    -- de URL die getest is
    started_at        TEXT    NOT NULL,
    finished_at       TEXT,
    status            TEXT    NOT NULL DEFAULT 'running'
                      CHECK (status IN ('running', 'waiting_for_mail', 'passed', 'failed')),
    form_type         TEXT,                                -- 'gravity_forms', 'unknown' of NULL (niet gevonden)
    failed_step       TEXT,                                -- 'page', 'find_form', 'fill', 'submit', 'mail'
    error_message     TEXT,                                -- leesbare oorzaak voor de melding
    screenshot_path   TEXT,
    mail_received_at  TEXT,
    alert_sent_at     TEXT
  );

  CREATE INDEX idx_test_runs_site_started ON test_runs (site_id, started_at);
  `,

  // 2: resultaat van de laatste formuliercontrole per site (stap 5)
  `
  ALTER TABLE sites ADD COLUMN check_status TEXT;      -- 'running', 'gravity_forms', 'unknown_form', 'no_form', 'page_error', 'error'
  ALTER TABLE sites ADD COLUMN check_message TEXT;     -- leesbare uitkomst
  ALTER TABLE sites ADD COLUMN check_details TEXT;     -- JSON: gevonden velden, spambeveiliging, waarschuwingen
  ALTER TABLE sites ADD COLUMN check_screenshot TEXT;  -- bestandsnaam in data/screenshots
  ALTER TABLE sites ADD COLUMN last_check_at TEXT;
  `,

  // 3: frequentie 'manual' (alleen handmatig testen) toestaan.
  // SQLite kan een CHECK niet wijzigen, dus de tabel wordt opnieuw opgebouwd; alle gegevens blijven behouden.
  `
  CREATE TABLE sites_new (
    id               INTEGER PRIMARY KEY,
    domain           TEXT    NOT NULL UNIQUE,
    form_url         TEXT,
    enabled          INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    schedule_type    TEXT    NOT NULL DEFAULT 'window' CHECK (schedule_type IN ('fixed', 'window')),
    fixed_time       TEXT,
    window_start     TEXT    NOT NULL DEFAULT '09:00',
    window_end       TEXT    NOT NULL DEFAULT '17:00',
    frequency        TEXT    NOT NULL DEFAULT 'weekdays' CHECK (frequency IN ('daily', 'weekdays', 'manual')),
    next_run_at      TEXT,
    created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    check_status     TEXT,
    check_message    TEXT,
    check_details    TEXT,
    check_screenshot TEXT,
    last_check_at    TEXT
  );

  INSERT INTO sites_new
    SELECT id, domain, form_url, enabled, schedule_type, fixed_time, window_start, window_end, frequency,
           next_run_at, created_at, updated_at, check_status, check_message, check_details, check_screenshot, last_check_at
    FROM sites;

  DROP TABLE sites;
  ALTER TABLE sites_new RENAME TO sites;
  `,
];
