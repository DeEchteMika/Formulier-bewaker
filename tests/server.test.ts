import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { beforeEach, describe, expect, it } from "vitest";
import { type Db, openDatabase } from "../src/db/database.ts";
import { getSite, listSites, saveCheckResult } from "../src/sites/repository.ts";
import { createTestRun } from "../src/runs/repository.ts";
import { createNotifier } from "../src/alerts/notifier.ts";
import { countUnread, listAlerts } from "../src/alerts/repository.ts";
import { buildServer } from "../src/web/server.ts";
import { formatClock, type MailCheckStatus } from "../src/mail/mail-checker.ts";

let db: Db;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDatabase(":memory:");
  app = await buildServer(db);
});

const post = (url: string, fields: Record<string, string>) =>
  app.inject({
    method: "POST",
    url,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    payload: new URLSearchParams(fields).toString(),
  });

const minimal = {
  domain: "voorbeeld.nl",
  schedule_type: "window",
  window_start: "09:00",
  window_end: "17:00",
  frequency: "weekdays",
  enabled: "on",
};

describe("webinterface", () => {
  it("toont een leeg dashboard", async () => {
    const response = await app.inject("/");
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("Nog geen sites");
  });

  it("voegt een site toe en toont hem op het dashboard", async () => {
    const response = await post("/sites", { ...minimal, domain: "https://www.Voorbeeld.nl/" });
    expect(response.statusCode).toBe(303);
    expect(listSites(db).map((s) => s.domain)).toEqual(["www.voorbeeld.nl"]);

    const dashboard = await app.inject(response.headers.location as string);
    expect(dashboard.body).toContain("www.voorbeeld.nl is toegevoegd.");
    expect(dashboard.body).toContain("/contact/");
    expect(dashboard.body).toContain("Werkdagen, willekeurig 09:00–17:00");
  });

  it("toont fouten in het formulier en slaat niets op", async () => {
    const response = await post("/sites", { ...minimal, domain: "geen domein" });
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain("geen geldige domeinnaam");
    expect(response.body).toContain('value="geen domein"'); // invoer blijft staan
    expect(listSites(db)).toHaveLength(0);
  });

  it("weigert een domein dat er al in staat", async () => {
    await post("/sites", minimal);
    const response = await post("/sites", minimal);
    expect(response.statusCode).toBe(409);
    expect(response.body).toContain("staat er al in");
  });

  it("wijzigt een site", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    const response = await post(`/sites/${site!.id}`, {
      ...minimal,
      form_url: "/offerte/",
      schedule_type: "fixed",
      fixed_time: "08:30",
      frequency: "daily",
    });
    expect(response.statusCode).toBe(303);
    expect(getSite(db, site!.id)).toMatchObject({
      form_url: "https://voorbeeld.nl/offerte/",
      schedule_type: "fixed",
      fixed_time: "08:30",
      frequency: "daily",
    });
  });

  it("schakelt een site uit en weer in", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    await post(`/sites/${site!.id}/toggle`, {});
    expect(getSite(db, site!.id)?.enabled).toBe(0);
    await post(`/sites/${site!.id}/toggle`, {});
    expect(getSite(db, site!.id)?.enabled).toBe(1);
  });

  it("slaat 'alleen handmatig' op en toont het op het dashboard", async () => {
    await post("/sites", { ...minimal, frequency: "manual" });
    expect(listSites(db)[0]?.frequency).toBe("manual");
    expect((await app.inject("/")).body).toContain("Alleen handmatig");
  });

  it("verwijdert een site pas na bevestiging, met testresultaten en screenshots", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "formulier-bewaker-test-"));
    const appWithShots = await buildServer(db, { screenshotDir: dir });
    await post("/sites", minimal);
    const [site] = listSites(db);
    writeFileSync(path.join(dir, "site-1-1.jpg"), "x");
    saveCheckResult(db, site!.id, { status: "no_form", message: "-", details: null, screenshot: "site-1-1.jpg" });
    db.prepare("INSERT INTO test_runs (site_id, test_code, form_url, started_at) VALUES (?, 'T', 'u', 'nu')").run(site!.id);

    const confirm = await appWithShots.inject(`/sites/${site!.id}/delete`);
    expect(confirm.statusCode).toBe(200);
    expect(confirm.body).toContain("Weet je zeker dat je voorbeeld.nl wilt verwijderen?");
    expect(confirm.body).toContain("1 testresultaat");
    expect(listSites(db)).toHaveLength(1); // de bevestigingspagina verwijdert nog niets

    const response = await appWithShots.inject({ method: "POST", url: `/sites/${site!.id}/delete` });
    expect(response.statusCode).toBe(303);
    expect(listSites(db)).toHaveLength(0);
    expect((db.prepare("SELECT COUNT(*) AS n FROM test_runs").get() as { n: number }).n).toBe(0);
    expect(existsSync(path.join(dir, "site-1-1.jpg"))).toBe(false);

    const dashboard = await appWithShots.inject(response.headers.location as string);
    expect(dashboard.body).toContain("De site en zijn testresultaten zijn verwijderd.");
    rmSync(dir, { recursive: true, force: true });
  });

  it("'Nu testen' maakt een test aan en vraagt bij een tweede test vandaag om bevestiging", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);

    const first = await post(`/sites/${site!.id}/test`, {});
    expect(first.statusCode).toBe(303);
    expect(first.headers.location).toMatch(/^\/tests\/\d+$/);
    // De standaard startTest voert niets uit, dus de test blijft "bezig": markeer hem als klaar.
    db.prepare("UPDATE test_runs SET status = 'submitted', submit_outcome = 'confirmed'").run();

    const second = await post(`/sites/${site!.id}/test`, {});
    expect(second.statusCode).toBe(200);
    expect(second.body).toContain("vandaag al getest");

    const confirmed = await post(`/sites/${site!.id}/test`, { confirm: "1" });
    expect(confirmed.statusCode).toBe(303);
    expect((db.prepare("SELECT COUNT(*) AS n FROM test_runs").get() as { n: number }).n).toBe(2);
  });

  it("toont tests op de sitepagina, de detailpagina en de historie", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    const response = await post(`/sites/${site!.id}/test`, {});
    db.prepare(
      `UPDATE test_runs SET status = 'submitted', submit_outcome = 'confirmed', message = 'Verstuurd. Bevestiging: “Bedankt”',
       filled_fields = '[{"label":"Naam","role":"Naam","value":"PDK Formtest"}]'`,
    ).run();

    const sitePage = await app.inject(`/sites/${site!.id}`);
    expect(sitePage.body).toContain("Nu testen");
    expect(sitePage.body).toContain("Verstuurd");
    expect(sitePage.body).toContain("nog niet gecontroleerd");

    const dashboard = await app.inject("/");
    expect(dashboard.body).toContain("Laatste test");
    expect(dashboard.body).toMatch(/Verstuurd<\/span>\s*<div class="sub">Vandaag/);
    expect(dashboard.body).toMatch(/aria-label="30 dagen: 1 gelukt, 29 dagen zonder test"/);
    expect(dashboard.body).toMatch(/<span class="stat-value">1<\/span>\s*<span class="stat-label"><span class="dot ok"/);

    const detail = await app.inject(response.headers.location as string);
    expect(detail.body).toMatch(/PDK-FORMTEST-\d{4}-\d{2}-\d{2}-R\d+/);
    expect(detail.body).toContain("PDK Formtest");

    const history = await app.inject("/historie");
    expect(history.body).toContain("voorbeeld.nl");
    expect(history.body).toContain("Verstuurd");

    const siteHistory = await app.inject(`/historie?site=${site!.id}`);
    expect(siteHistory.body).toContain("Alle sites");
    expect(siteHistory.body).not.toContain('<th scope="col">Site</th>');
  });

  it("de planningspagina wijzigt alleen de planning", async () => {
    await post("/sites", { ...minimal, form_url: "/offerte/" });
    const [site] = listSites(db);
    expect((await app.inject(`/sites/${site!.id}/planning`)).body).toContain("Planning opslaan");

    const bad = await post(`/sites/${site!.id}/planning`, { frequency: "daily", schedule_type: "fixed", fixed_time: "" });
    expect(bad.statusCode).toBe(400);

    const ok = await post(`/sites/${site!.id}/planning`, { frequency: "daily", schedule_type: "fixed", fixed_time: "08:30" });
    expect(ok.statusCode).toBe(303);
    expect(getSite(db, site!.id)).toMatchObject({
      frequency: "daily",
      schedule_type: "fixed",
      fixed_time: "08:30",
      form_url: "https://voorbeeld.nl/offerte/", // ongewijzigd
      domain: "voorbeeld.nl",
    });
  });

  it("plant een losse test in, weigert het verleden en kan annuleren", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const date = tomorrow.toLocaleDateString("sv-SE");

    const form = await app.inject(`/sites/${site!.id}/inplannen`);
    expect(form.body).toContain(`value="${date}"`); // voorstel: morgen

    const past = await post(`/sites/${site!.id}/inplannen`, { date: "2020-01-01", time: "10:00" });
    expect(past.body).toContain("Kies een moment in de toekomst.");
    const invalid = await post(`/sites/${site!.id}/inplannen`, { date: "2026-02-31", time: "10:00" });
    expect(invalid.body).toContain("Vul een geldige datum en tijd in.");

    const ok = await post(`/sites/${site!.id}/inplannen`, { date, time: "10:00" });
    expect(ok.statusCode).toBe(303);
    const at = new Date(getSite(db, site!.id)!.one_off_at!);
    expect([at.toLocaleDateString("sv-SE"), at.getHours(), at.getMinutes()]).toEqual([date, 10, 0]);

    const page = await app.inject(`/sites/${site!.id}`);
    expect(page.body).toContain("Morgen 10:00");

    await post(`/sites/${site!.id}/inplannen/annuleren`, {});
    expect(getSite(db, site!.id)!.one_off_at).toBeNull();
  });

  it("vraagt bevestiging om in te plannen op een dag waarop al getest is", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    await post(`/sites/${site!.id}/test`, {}); // test van vandaag
    const later = new Date(Date.now() + 2 * 60 * 60_000);
    const fields = { date: later.toLocaleDateString("sv-SE"), time: later.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" }) };
    if (later.toLocaleDateString("sv-SE") !== new Date().toLocaleDateString("sv-SE")) return; // test vlak voor middernacht: overslaan

    const warn = await post(`/sites/${site!.id}/inplannen`, fields);
    expect(warn.body).toContain("al getest");
    expect(getSite(db, site!.id)!.one_off_at).toBeNull();

    const confirmed = await post(`/sites/${site!.id}/inplannen`, { ...fields, confirm: "1" });
    expect(confirmed.statusCode).toBe(303);
    expect(getSite(db, site!.id)!.one_off_at).not.toBeNull();
  });

  it("toont meldingen in de linkerbalk en op de meldingenpagina; openen = gelezen", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    expect((await app.inject("/")).body).toContain("Nog geen meldingen");

    const run = createTestRun(db, site!.id, "scheduled", "https://voorbeeld.nl/contact/");
    db.prepare("UPDATE test_runs SET status = 'failed', message = 'E-mail ongeldig.' WHERE id = ?").run(run.id);
    await createNotifier(db, { log: () => {} }).handleRun(run.id);

    const dashboard = await app.inject("/");
    expect(dashboard.body).toContain('<span class="count" aria-label="1 ongelezen">1</span>');
    expect(dashboard.body).toContain("Test mislukt");
    expect(dashboard.body).toContain("<title>(1) Overzicht");

    const page = await app.inject("/meldingen");
    expect(page.body).toContain("E-mail ongeldig.");
    expect(page.body).toContain("Alleen dashboard");

    const [alert] = listAlerts(db);
    const open = await app.inject(`/meldingen/${alert!.id}`);
    expect(open.statusCode).toBe(303);
    expect(open.headers.location).toBe(`/tests/${run.id}`);
    expect(countUnread(db)).toBe(0);
  });

  it("toont of de mailcontrole nog kijkt: linkerbalk en wachtende test", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    const run = createTestRun(db, site!.id, "manual", "https://voorbeeld.nl/contact/");
    db.prepare("UPDATE test_runs SET status = 'waiting_for_mail', submitted_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      run.id,
    );

    // Mailcontrole uit
    let page = await app.inject(`/tests/${run.id}`);
    expect(page.body).toContain("Mailcontrole: uit");
    expect(page.body).toContain("Pagina ververst om");
    expect(page.body).toContain("De mailcontrole staat uit");

    // Mailcontrole aan, laatste controle mislukt
    const checkedAt = new Date(Date.now() - 20_000);
    let status: MailCheckStatus = { lastCheckAt: checkedAt, error: "Login failed" };
    const withMail = await buildServer(db, { mailStatus: () => status });
    page = await withMail.inject(`/tests/${run.id}`);
    expect(page.body).toContain(`Mailbox: controle mislukt om ${formatClock(checkedAt)}`);
    expect(page.body).toContain("Laatste controle mislukt");
    expect(page.body).toContain("Login failed");

    // Gelukt, nog niets gevonden
    status = { lastCheckAt: checkedAt, error: null };
    page = await withMail.inject(`/tests/${run.id}`);
    expect(page.body).toContain(`Mailbox gecontroleerd om ${formatClock(checkedAt)}`);
    expect(page.body).toMatch(/Mailbox laatst gecontroleerd om .* \(2\d s geleden\) · nog niets gevonden/);
    expect(page.body).toContain("Uiterlijk tot");
  });

  it("escapet HTML in invoer", async () => {
    const response = await post("/sites", { ...minimal, domain: "<script>alert(1)</script>" });
    expect(response.body).not.toContain("<script>alert(1)</script>");
  });

  it("geeft 404 voor een onbekende site", async () => {
    expect((await app.inject("/sites/999/edit")).statusCode).toBe(404);
    expect((await app.inject("/sites/abc/edit")).statusCode).toBe(404);
  });
});
