import { describe, expect, it } from "vitest";
import {
  DEFAULT_VALUES,
  type FormValues,
  normalizeDomain,
  normalizeFormUrl,
  parseSiteForm,
} from "../src/sites/validation.ts";

const form = (overrides: Partial<FormValues>): FormValues => ({ ...DEFAULT_VALUES, ...overrides });

describe("normalizeDomain", () => {
  it.each([
    ["voorbeeld.nl", "voorbeeld.nl"],
    ["  Voorbeeld.NL  ", "voorbeeld.nl"],
    ["https://www.voorbeeld.nl/", "www.voorbeeld.nl"],
    ["http://voorbeeld.nl/contact/?a=1", "voorbeeld.nl"],
    ["stagiair.pdk-test.nl", "stagiair.pdk-test.nl"],
    ["bakkerij-de-bol.co.uk", "bakkerij-de-bol.co.uk"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeDomain(input)).toBe(expected);
  });

  it.each(["", "voorbeeld", "voorbeeld.", "-voorbeeld.nl", "voor beeld.nl", "ftp://voorbeeld.nl", "localhost", "127.0.0.1"])(
    "weigert %j",
    (input) => {
      expect(normalizeDomain(input)).toBeNull();
    },
  );
});

describe("normalizeFormUrl", () => {
  it("leeg betekent standaard /contact/", () => {
    expect(normalizeFormUrl("", "voorbeeld.nl")).toBeNull();
  });

  it("maakt van een pad een volledige URL op het eigen domein", () => {
    expect(normalizeFormUrl("/offerte/", "voorbeeld.nl")).toBe("https://voorbeeld.nl/offerte/");
  });

  it("accepteert een volledige URL", () => {
    expect(normalizeFormUrl("https://voorbeeld.nl/a/b/", "voorbeeld.nl")).toBe("https://voorbeeld.nl/a/b/");
  });

  it("vult https:// aan als het ontbreekt", () => {
    expect(normalizeFormUrl("voorbeeld.nl/offerte/", "voorbeeld.nl")).toBe("https://voorbeeld.nl/offerte/");
  });

  it("weigert onzin", () => {
    expect(normalizeFormUrl("niet een url", "voorbeeld.nl")).toBeUndefined();
    expect(normalizeFormUrl("javascript://alert(1)", "voorbeeld.nl")).toBeUndefined();
  });
});

describe("parseSiteForm", () => {
  it("een domeinnaam is genoeg", () => {
    const result = parseSiteForm(form({ domain: "voorbeeld.nl" }));
    expect(result).toEqual({
      ok: true,
      value: {
        domain: "voorbeeld.nl",
        formUrl: null,
        enabled: true,
        scheduleType: "window",
        fixedTime: null,
        windowStart: "09:00",
        windowEnd: "17:00",
        frequency: "weekdays",
      },
    });
  });

  it("geeft een melding bij een leeg of ongeldig domein", () => {
    const empty = parseSiteForm(form({ domain: "" }));
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.errors.domain).toMatch(/Vul een domeinnaam in/);

    const invalid = parseSiteForm(form({ domain: "geen domein" }));
    if (!invalid.ok) expect(invalid.errors.domain).toMatch(/geen geldige domeinnaam/);
  });

  it("vast tijdstip vraagt een tijd", () => {
    const missing = parseSiteForm(form({ domain: "voorbeeld.nl", schedule_type: "fixed", fixed_time: "" }));
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.errors.fixed_time).toBeDefined();

    const ok = parseSiteForm(form({ domain: "voorbeeld.nl", schedule_type: "fixed", fixed_time: "08:30" }));
    expect(ok.ok && ok.value.fixedTime).toBe("08:30");
  });

  it("tijdvak: eindtijd moet na begintijd liggen", () => {
    const result = parseSiteForm(form({ domain: "voorbeeld.nl", window_start: "17:00", window_end: "09:00" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.window_end).toMatch(/na de begintijd/);
  });

  it("weigert ongeldige tijden en keuzes", () => {
    const result = parseSiteForm(
      form({ domain: "voorbeeld.nl", window_start: "25:00", frequency: "wekelijks", schedule_type: "soms" }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.frequency).toBeDefined();
      expect(result.errors.schedule_type).toBeDefined();
    }
  });

  it("alleen handmatig: testmoment is niet verplicht", () => {
    const result = parseSiteForm(
      form({ domain: "voorbeeld.nl", frequency: "manual", schedule_type: "", window_start: "", window_end: "" }),
    );
    expect(result).toMatchObject({
      ok: true,
      value: { frequency: "manual", scheduleType: "window", windowStart: "09:00", windowEnd: "17:00" },
    });
  });

  it("alleen handmatig: bewaart een geldig tijdstip voor later", () => {
    const result = parseSiteForm(
      form({ domain: "voorbeeld.nl", frequency: "manual", schedule_type: "fixed", fixed_time: "08:30" }),
    );
    expect(result.ok && result.value.fixedTime).toBe("08:30");
  });

  it("een niet-aangevinkt vakje betekent uitgeschakeld", () => {
    const result = parseSiteForm(form({ domain: "voorbeeld.nl", enabled: "" }));
    expect(result.ok && result.value.enabled).toBe(false);
  });
});
