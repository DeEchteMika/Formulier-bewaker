// Invoer van het formulier "site toevoegen/wijzigen" controleren en omzetten.

import type { Frequency, ScheduleType } from "./site.ts";

export interface SiteInput {
  domain: string;
  formUrl: string | null;
  enabled: boolean;
  scheduleType: ScheduleType;
  fixedTime: string | null;
  windowStart: string;
  windowEnd: string;
  frequency: Frequency;
}

/** De velden van het formulier, precies zoals ze in de HTML heten. */
export const FORM_FIELDS = [
  "domain",
  "form_url",
  "enabled",
  "schedule_type",
  "fixed_time",
  "window_start",
  "window_end",
  "frequency",
] as const;
export type FormField = (typeof FORM_FIELDS)[number];
export type FormValues = Record<FormField, string>;
export type FieldErrors = Partial<Record<FormField, string>>;

export type ParseResult = { ok: true; value: SiteInput } | { ok: false; errors: FieldErrors };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
// Labels van letters, cijfers en streepjes, gescheiden door punten, met een extensie van minimaal 2 letters.
const HOSTNAME = /^(?:(?!-)[a-z0-9-]{1,63}(?<!-)\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

export const DEFAULT_VALUES: FormValues = {
  domain: "",
  form_url: "",
  enabled: "on",
  schedule_type: "window",
  fixed_time: "",
  window_start: "09:00",
  window_end: "17:00",
  frequency: "weekdays",
};

/** Haalt de ruwe tekstwaarden uit een formulierverzending. Ontbrekende velden worden "". */
export function formValuesFrom(body: unknown): FormValues {
  const source = (body ?? {}) as Record<string, unknown>;
  const values = {} as FormValues;
  for (const field of FORM_FIELDS) {
    const value = source[field];
    values[field] = typeof value === "string" ? value.trim() : "";
  }
  return values;
}

/**
 * Maakt van wat iemand invult een kale domeinnaam.
 * "https://www.Voorbeeld.nl/contact/" wordt "www.voorbeeld.nl". Geeft null als het geen geldig domein is.
 */
export function normalizeDomain(raw: string): string | null {
  let value = raw.trim().toLowerCase();
  if (value === "") return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(value)) value = `https://${value}`;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return HOSTNAME.test(url.hostname) ? url.hostname : null;
}

/**
 * Zet een afwijkende formulier-URL om naar een volledige URL.
 * Een pad zoals "/offerte/" wordt "https://[domein]/offerte/". Leeg wordt null (= standaard /contact/).
 * Geeft undefined als de invoer ongeldig is.
 */
export function normalizeFormUrl(raw: string, domain: string): string | null | undefined {
  const value = raw.trim();
  if (value === "") return null;

  let candidate: string;
  if (value.startsWith("/")) candidate = `https://${domain}${value}`;
  else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) candidate = value;
  else candidate = `https://${value}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  if (!HOSTNAME.test(url.hostname)) return undefined;
  return url.href;
}

/** Controleert alle velden en geeft óf een nette SiteInput, óf per veld een foutmelding. */
export function parseSiteForm(values: FormValues): ParseResult {
  const errors: FieldErrors = {};

  const domain = normalizeDomain(values.domain);
  if (values.domain === "") errors.domain = "Vul een domeinnaam in.";
  else if (domain === null) errors.domain = "Dit is geen geldige domeinnaam, bijvoorbeeld voorbeeld.nl.";

  const formUrl = domain ? normalizeFormUrl(values.form_url, domain) : null;
  if (formUrl === undefined) {
    errors.form_url = "Vul een volledige URL in (https://…) of een pad zoals /offerte/.";
  }

  const frequency = values.frequency;
  if (frequency !== "daily" && frequency !== "weekdays" && frequency !== "manual") {
    errors.frequency = "Kies werkdagen, dagelijks of alleen handmatig.";
  }
  const manual = frequency === "manual";

  // Bij "alleen handmatig" wordt het testmoment niet gebruikt; een ongeldige keuze valt dan terug op de standaard.
  let scheduleType = values.schedule_type;
  if (scheduleType !== "fixed" && scheduleType !== "window") {
    if (manual) scheduleType = "window";
    else errors.schedule_type = "Kies een vast tijdstip of een tijdvak.";
  }

  let fixedTime: string | null = null;
  let windowStart = DEFAULT_VALUES.window_start;
  let windowEnd = DEFAULT_VALUES.window_end;
  const validWindow =
    TIME.test(values.window_start) && TIME.test(values.window_end) && values.window_start < values.window_end;

  if (manual) {
    // Testmoment niet verplicht, maar bewaar wat geldig is (handig als je later weer gaat plannen).
    if (TIME.test(values.fixed_time)) fixedTime = values.fixed_time;
    if (validWindow) {
      windowStart = values.window_start;
      windowEnd = values.window_end;
    }
  } else if (scheduleType === "fixed") {
    if (!TIME.test(values.fixed_time)) errors.fixed_time = "Vul een tijdstip in (uu:mm).";
    else fixedTime = values.fixed_time;
    // Het tijdvak wordt dan niet gebruikt; bewaar het alleen als het geldig is.
    if (validWindow) {
      windowStart = values.window_start;
      windowEnd = values.window_end;
    }
  } else if (scheduleType === "window") {
    if (!TIME.test(values.window_start)) errors.window_start = "Vul een begintijd in (uu:mm).";
    if (!TIME.test(values.window_end)) errors.window_end = "Vul een eindtijd in (uu:mm).";
    if (!errors.window_start && !errors.window_end) {
      if (values.window_start >= values.window_end) {
        errors.window_end = "De eindtijd moet na de begintijd liggen.";
      } else {
        windowStart = values.window_start;
        windowEnd = values.window_end;
      }
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      domain: domain!,
      formUrl: formUrl ?? null,
      enabled: values.enabled === "on",
      scheduleType: scheduleType as ScheduleType,
      fixedTime,
      windowStart,
      windowEnd,
      frequency: frequency as Frequency,
    },
  };
}
