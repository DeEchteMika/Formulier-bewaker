import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Detection, detectForm } from "../src/forms/detect.ts";
import * as pages from "./fixtures/pages.ts";

let browser: Browser;
let page: Page;

beforeAll(async () => {
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage();
  // Externe scripts (zoals reCAPTCHA) niet echt laden: alleen de HTML telt.
  await page.route("**/*", (route) => (route.request().resourceType() === "document" ? route.continue() : route.abort()));
});

afterAll(async () => {
  await browser.close();
});

async function detect(html: string): Promise<Detection> {
  await page.setContent(html);
  return detectForm(page, "https://voorbeeld.nl/contact/");
}

describe("formulier herkennen", () => {
  it("herkent een Gravity Forms-formulier met zijn velden", async () => {
    const result = await detect(pages.gravityFormPage);
    expect(result.type).toBe("gravity_forms");
    expect(result.formId).toBe(1);
    expect(result.formTitle).toBe("Contactformulier");
    expect(result.fields.map((f) => [f.label, f.type, f.required, f.fillable])).toEqual([
      ["Naam", "text", true, true],
      ["E-mail", "email", true, true],
      ["Telefoon", "phone", false, true],
      ["Bericht", "textarea", true, true],
    ]);
    expect(result.message).toBe(
      "Gravity Forms-formulier gevonden (formulier 1, 4 velden: Naam, E-mail, Telefoon, Bericht).",
    );
    expect(result.warnings).toEqual([]);
    expect(result.spamProtection.join()).toMatch(/Honeypot/);
  });

  it("slaat de honeypot en verborgen velden over", async () => {
    const result = await detect(pages.gravityFormPage);
    const labels = result.fields.map((f) => f.label);
    expect(labels).not.toContain("Comments");
    expect(labels).not.toContain("Bedrijfsnaam (voorwaardelijk verborgen)");
  });

  it("waarschuwt bij velden die de tool niet kan invullen en bij een captcha", async () => {
    const result = await detect(pages.gravityFormWithProblemsPage);
    expect(result.type).toBe("gravity_forms");
    expect(result.spamProtection).toContain("reCAPTCHA");
    expect(result.warnings.join("\n")).toMatch(/Verplicht veld "Bijlage" \(type fileupload\)/);
    expect(result.warnings.join("\n")).toMatch(/captcha/);
  });

  it("kiest bij meerdere formulieren het contactformulier", async () => {
    const result = await detect(pages.twoGravityFormsPage);
    expect(result.formId).toBe(1);
    expect(result.warnings.join()).toMatch(/2 Gravity Forms-formulieren/);
  });

  it("herkent onzichtbare reCAPTCHA v3", async () => {
    const result = await detect(pages.recaptchaV3Page);
    expect(result.spamProtection).toContain("reCAPTCHA v3 (onzichtbaar)");
  });

  it("meldt een onbekend formulier (Contact Form 7) zonder te gokken", async () => {
    const result = await detect(pages.contactForm7Page);
    expect(result.type).toBe("unknown_form");
    expect(result.plugin).toBe("Contact Form 7");
    expect(result.message).toMatch(/lijkt op Contact Form 7/);
    expect(result.message).toMatch(/niets ingevuld/);
    expect(result.fields).toEqual([]);
  });

  it("meldt een eigen (onbekend) formulier", async () => {
    const result = await detect(pages.plainFormPage);
    expect(result.type).toBe("unknown_form");
    expect(result.plugin).toBeNull();
  });

  it("telt zoek- en nieuwsbriefvelden niet als contactformulier", async () => {
    const result = await detect(pages.noContactFormPage);
    expect(result.type).toBe("no_form");
    expect(result.message).toMatch(/Geen formulier gevonden op https:\/\/voorbeeld\.nl\/contact\//);
  });
});
