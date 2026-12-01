// Invullen en versturen tegen een lokale testserver die nabootst hoe echte formulieren reageren.

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../src/db/database.ts";
import { runFormTest } from "../src/forms/submit.ts";
import { getTestRun, listTestRuns, testRunToday } from "../src/runs/repository.ts";
import { createTestRunner } from "../src/runs/test-runner.ts";
import { createSite } from "../src/sites/repository.ts";
import * as pages from "./fixtures/pages.ts";

let browser: Browser;
let server: Server;
let base: string;
let tmp: string;
const posts: { url: string; fields: Record<string, string> }[] = [];

const html = (body: string) => `<!doctype html><html><head><meta charset="utf-8"></head><body>${body}</body></html>`;

beforeAll(async () => {
  browser = await chromium.launch({ headless: true });
  tmp = mkdtempSync(path.join(tmpdir(), "formulier-bewaker-submit-"));

  server = createServer((request, response) => {
    const url = request.url ?? "/";
    const send = (status: number, body: string, headers: Record<string, string> = {}) =>
      response.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers }).end(body);

    if (request.method === "POST") {
      let raw = "";
      request.on("data", (chunk) => (raw += chunk));
      request.on("end", () => {
        posts.push({ url, fields: Object.fromEntries(new URLSearchParams(raw)) });
        if (url === "/verstuur/") send(302, "", { location: "/contact/?verzonden=1" });
        else if (url === "/gf/") send(200, pages.gfConfirmationPage);
        else if (url === "/gf-email/") {
          // Zoals een site die example.com afkeurt: GF-validatiefout bij het e-mailveld.
          const rejected = (posts.at(-1)!.fields.input_2 ?? "").endsWith("@example.com");
          send(200, rejected ? pages.gravityFormEmailPage("/gf-email/", true) : pages.gfConfirmationPage);
        } else if (url === "/stil/") send(200, pages.stagiairFormPage("/stil/"));
        else if (url === "/fout/") send(500, html("<h1>Internal Server Error</h1>"));
        else if (url === "/weiger/")
          send(200, html('<p class="melding">Er ging iets mis, probeer het later opnieuw.</p>') + pages.stagiairFormPage("/weiger/"));
        else send(404, "");
      });
      return;
    }

    if (url === "/contact/") send(200, pages.stagiairFormPage("/verstuur/"));
    else if (url === "/contact/?verzonden=1") send(200, html("<h1>Contact</h1><p>Bedankt voor uw bericht! We nemen snel contact op.</p>"));
    else if (url === "/gf-contact/") send(200, pages.gravityFormConsentPage("/gf/"));
    else if (url === "/gf-email-contact/") send(200, pages.gravityFormEmailPage("/gf-email/"));
    else if (url === "/stil-contact/") send(200, pages.stagiairFormPage("/stil/"));
    else if (url === "/fout-contact/") send(200, pages.stagiairFormPage("/fout/"));
    else if (url === "/weiger-contact/") send(200, pages.stagiairFormPage("/weiger/"));
    else if (url === "/onbekend/") send(200, pages.unknownRequiredFieldPage);
    else if (url === "/captcha/") send(200, pages.gravityFormWithProblemsPage);
    else send(404, html("<h1>Niet gevonden</h1>"));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await browser.close();
  server.close();
  rmSync(tmp, { recursive: true, force: true });
});

beforeEach(() => {
  posts.length = 0;
});

const data = { testCode: "PDK-FORMTEST-2026-12-01-R1", email: "pdk-formtest@example.com" };

describe("runFormTest", () => {
  it("vult het stagiair-formulier in, verstuurt het en ziet de bevestiging", async () => {
    const before = path.join(tmp, "voor.jpg");
    const after = path.join(tmp, "na.jpg");
    const result = await runFormTest(browser, { url: `${base}/contact/`, ...data, screenshotBefore: before, screenshotAfter: after });

    expect(result.outcome).toBe("confirmed");
    expect(result.confirmation).toBe("Bedankt voor uw bericht! We nemen snel contact op.");
    expect(result.formType).toBe("other_form");

    // Wat de server ontving: testgegevens, testcode in het bericht, honeypot leeg, verborgen velden onaangeroerd.
    expect(posts).toHaveLength(1);
    expect(posts[0]!.fields).toMatchObject({
      naam: "PDK Formtest",
      email: "pdk-formtest@example.com",
      telefoon: "0000000000",
      bericht: "PDK-FORMTEST-2026-12-01-R1 — automatische test, niet beantwoorden",
      website: "",
      action: "stagiair_contact",
      stagiair_contact_nonce: "20d19cb424",
    });
    expect(result.filled.map((f) => f.label)).toEqual(["Naam", "E-mailadres", "Telefoonnummer", "Bericht"]);
    expect(existsSync(before) && existsSync(after)).toBe(true);
  });

  it("vult Gravity Forms in met voornaam, achternaam, keuzelijst en toestemming", async () => {
    const result = await runFormTest(browser, { url: `${base}/gf-contact/`, ...data });
    expect(result.outcome).toBe("confirmed");
    expect(result.confirmation).toMatch(/^Bedankt voor uw aanvraag!/);
    expect(posts[0]!.fields).toMatchObject({
      "input_1.3": "PDK",
      "input_1.6": "Formtest",
      input_2: "Offerte",
      input_3: "PDK-FORMTEST-2026-12-01-R1 — automatische test, niet beantwoorden",
      "input_4.1": "1",
    });
  });

  it("meldt een serverfout na versturen en probeert dan NIET opnieuw (geen dubbele lead)", async () => {
    const result = await runFormTest(browser, { url: `${base}/fout-contact/`, ...data, fallbackEmail: "reserve@voorbeeld.nl" });
    expect(result.outcome).toBe("rejected");
    expect(result.submitted).toBe(true);
    expect(result.message).toMatch(/HTTP 500/);
    expect(posts).toHaveLength(1);
  });

  it("geeft een duidelijke foutmelding per veld als Gravity Forms weigert", async () => {
    const result = await runFormTest(browser, { url: `${base}/gf-email-contact/`, ...data });
    expect(result.outcome).toBe("rejected");
    expect(result.attempts).toBe(1);
    expect(result.message).toBe("Het formulier weigerde de inzending. E-mailadres: The email address entered is invalid.");
  });

  it("probeert één keer opnieuw met het reserve-adres als het formulier weigert", async () => {
    const result = await runFormTest(browser, {
      url: `${base}/gf-email-contact/`,
      ...data,
      fallbackEmail: "pdk.formtest@gmail.com",
    });
    expect(result.outcome).toBe("confirmed");
    expect(result.attempts).toBe(2);
    expect(posts.map((p) => p.fields.input_2)).toEqual(["pdk-formtest@example.com", "pdk.formtest@gmail.com"]);
    expect(posts[1]!.fields.input_3).toContain(data.testCode); // zelfde testcode
    expect(result.message).toMatch(/^Eerste poging met pdk-formtest@example\.com geweigerd: .*E-mailadres: The email address entered is invalid\. Tweede poging met pdk\.formtest@gmail\.com: Verstuurd\./);
    expect(result.filled.find((f) => f.label === "E-mailadres")?.value).toBe("pdk.formtest@gmail.com");
  });

  it("meldt een foutmelding van het formulier", async () => {
    const result = await runFormTest(browser, { url: `${base}/weiger-contact/`, ...data });
    expect(result.outcome).toBe("rejected");
    expect(result.message).toMatch(/Er ging iets mis/);
  });

  it("meldt als er geen bevestiging komt", async () => {
    const result = await runFormTest(browser, { url: `${base}/stil-contact/`, ...data, submitTimeoutMs: 2_500 });
    expect(result.outcome).toBe("unconfirmed");
    expect(result.submitted).toBe(true);
    expect(result.message).toMatch(/geen bevestiging/);
  });

  it("verstuurt niets bij een verplicht veld dat de tool niet herkent", async () => {
    const result = await runFormTest(browser, { url: `${base}/onbekend/`, ...data });
    expect(result.outcome).toBe("not_submitted");
    expect(result.failedStep).toBe("find_form");
    expect(posts).toHaveLength(0);
  });

  it("verstuurt niets als er een captcha staat", async () => {
    const result = await runFormTest(browser, { url: `${base}/captcha/`, ...data });
    expect(result.outcome).toBe("not_submitted");
    expect(result.message).toMatch(/captcha/);
    expect(posts).toHaveLength(0);
  });

  it("meldt een pagina die niet bestaat", async () => {
    const result = await runFormTest(browser, { url: `${base}/weg/`, ...data });
    expect(result.outcome).toBe("page_error");
    expect(result.failedStep).toBe("page");
  });
});

describe("createTestRunner", () => {
  it("maakt een test aan met unieke testcode en slaat de uitkomst op", async () => {
    const db = openDatabase(":memory:");
    const siteId = createSite(db, {
      domain: "voorbeeld.nl",
      formUrl: `${base}/contact/`,
      enabled: true,
      scheduleType: "window",
      fixedTime: null,
      windowStart: "09:00",
      windowEnd: "17:00",
      frequency: "manual",
    });
    const runner = createTestRunner(db, path.join(tmp, "runs"), {
      email: "pdk-formtest@example.com",
      browserProvider: async () => browser,
    });

    const runId = runner.start(siteId, "manual");
    const started = getTestRun(db, runId)!;
    expect(started.status).toBe("running");
    expect(started.test_code).toMatch(new RegExp(`^PDK-FORMTEST-\\d{4}-\\d{2}-\\d{2}-R${runId}$`));
    expect(testRunToday(db, siteId)?.id).toBe(runId);

    await runner.idle();
    const run = getTestRun(db, runId)!;
    expect(run).toMatchObject({ status: "submitted", submit_outcome: "confirmed", form_type: "other_form" });
    expect(run.submitted_at).not.toBeNull();
    expect(run.screenshot_before).toBe(`run-${runId}-voor.jpg`);
    expect(posts[0]!.fields.bericht).toContain(run.test_code);
    expect(listTestRuns(db, { siteId })).toHaveLength(1);
  });

  it("met testmailbox: verstuurde test wacht daarna op de mail", async () => {
    const db = openDatabase(":memory:");
    const siteId = createSite(db, {
      domain: "voorbeeld.nl",
      formUrl: `${base}/contact/`,
      enabled: true,
      scheduleType: "window",
      fixedTime: null,
      windowStart: "09:00",
      windowEnd: "17:00",
      frequency: "manual",
    });
    const finished: number[] = [];
    const runner = createTestRunner(db, path.join(tmp, "runs-mail"), {
      email: "pdk-formtest@example.com",
      browserProvider: async () => browser,
      mailCheck: true,
      onFinished: (id) => {
        finished.push(id);
      },
    });
    const runId = runner.start(siteId, "manual");
    await runner.idle();
    expect(getTestRun(db, runId)).toMatchObject({ status: "waiting_for_mail", finished_at: null });
    expect(finished).toEqual([runId]);
  });
});
