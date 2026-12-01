// Formuliercontrole tegen een lokale testserver (geen echte sites nodig).

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkForm, describeNavigationError } from "../src/forms/check.ts";
import { createSiteChecker } from "../src/forms/site-checker.ts";
import { openDatabase } from "../src/db/database.ts";
import { createSite, getSite } from "../src/sites/repository.ts";
import { checkBadge } from "../src/sites/site.ts";
import { gravityFormPage } from "./fixtures/pages.ts";

let browser: Browser;
let server: Server;
let base: string;
let tmp: string;

beforeAll(async () => {
  browser = await chromium.launch({ headless: true });
  tmp = mkdtempSync(path.join(tmpdir(), "formulier-bewaker-test-"));

  server = createServer((request, response) => {
    if (request.url === "/contact/") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(gravityFormPage);
    } else if (request.url === "/oud-contact/") {
      response.writeHead(301, { location: "/contact/" }).end();
    } else if (request.url === "/geheim/") {
      response.writeHead(401, { "www-authenticate": "Basic" }).end("wachtwoord nodig");
    } else {
      response.writeHead(404, { "content-type": "text/html" }).end("<h1>Niet gevonden</h1>");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await browser.close();
  server.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe("checkForm", () => {
  it("vindt het Gravity Forms-formulier en maakt een screenshot", async () => {
    const file = path.join(tmp, "shot.jpg");
    const result = await checkForm(browser, `${base}/contact/`, file);
    expect(result.status).toBe("gravity_forms");
    expect(result.details.httpStatus).toBe(200);
    expect(result.details.fields).toHaveLength(4);
    expect(result.screenshotTaken).toBe(true);
    expect(existsSync(file)).toBe(true);
  });

  it("meldt een 404 duidelijk", async () => {
    const result = await checkForm(browser, `${base}/bestaat-niet/`);
    expect(result.status).toBe("page_error");
    expect(result.message).toMatch(/HTTP 404 \(pagina niet gevonden\)/);
  });

  it("meldt een pagina met wachtwoord", async () => {
    const result = await checkForm(browser, `${base}/geheim/`);
    expect(result.status).toBe("page_error");
    expect(result.message).toMatch(/401 \(de pagina vraagt een wachtwoord\)/);
  });

  it("volgt doorverwijzingen en vermeldt ze", async () => {
    const result = await checkForm(browser, `${base}/oud-contact/`);
    expect(result.status).toBe("gravity_forms");
    expect(result.message).toMatch(/Doorverwezen naar .*\/contact\//);
  });

  it("meldt een server die niet bereikbaar is", async () => {
    // Een poort die net vrij is gemaakt: daar luistert niets meer.
    const temp = createServer();
    await new Promise<void>((resolve) => temp.listen(0, "127.0.0.1", resolve));
    const closedPort = (temp.address() as AddressInfo).port;
    await new Promise((resolve) => temp.close(resolve));

    const result = await checkForm(browser, `http://127.0.0.1:${closedPort}/contact/`);
    expect(result.status).toBe("page_error");
    expect(result.message).toBe("De server weigert de verbinding.");
  });
});

describe("describeNavigationError", () => {
  it("vertaalt bekende browserfouten", () => {
    expect(describeNavigationError(new Error("net::ERR_NAME_NOT_RESOLVED at https://x"))).toMatch(/DNS/);
    expect(describeNavigationError(new Error("page.goto: Timeout 30000ms exceeded."))).toMatch(/30 seconden/);
    expect(describeNavigationError(new Error("net::ERR_CERT_DATE_INVALID"))).toMatch(/SSL-certificaat/);
  });
});

describe("createSiteChecker", () => {
  it("slaat de uitkomst op bij de site", async () => {
    const db = openDatabase(":memory:");
    const id = createSite(db, {
      domain: "voorbeeld.nl",
      formUrl: `${base}/contact/`,
      enabled: true,
      scheduleType: "window",
      fixedTime: null,
      windowStart: "09:00",
      windowEnd: "17:00",
      frequency: "weekdays",
    });
    const checker = createSiteChecker(db, path.join(tmp, "shots"), async () => browser);

    checker.request(id);
    expect(getSite(db, id)?.check_status).toBe("running");
    await checker.idle();

    const site = getSite(db, id)!;
    expect(site.check_status).toBe("gravity_forms");
    expect(site.check_message).toMatch(/Gravity Forms-formulier gevonden/);
    expect(site.last_check_at).not.toBeNull();
    expect(site.check_screenshot).toMatch(/^site-\d+-\d+\.jpg$/);
    expect(existsSync(path.join(tmp, "shots", site.check_screenshot!))).toBe(true);
    expect(checkBadge(site)).toEqual({ label: "Gravity Forms gevonden", tone: "ok" });
  });
});
