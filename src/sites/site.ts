// Een site zoals hij in de database staat, plus hulpfuncties om hem te tonen.

import type { CheckDetails, CheckStatus } from "../forms/check.ts";

export type ScheduleType = "fixed" | "window";
/** 'manual' = geen planning, alleen testen via de knop "Nu testen". */
export type Frequency = "daily" | "weekdays" | "manual";
/** Status van de formuliercontrole: de uitkomst, of 'running' (bezig) / 'error' (controle zelf mislukt). */
export type SiteCheckStatus = CheckStatus | "running" | "error";

export interface Site {
  id: number;
  domain: string;
  form_url: string | null;
  enabled: 0 | 1;
  schedule_type: ScheduleType;
  fixed_time: string | null;
  window_start: string;
  window_end: string;
  frequency: Frequency;
  next_run_at: string | null;
  created_at: string;
  updated_at: string;
  check_status: SiteCheckStatus | null;
  check_message: string | null;
  check_details: string | null; // JSON van CheckDetails
  check_screenshot: string | null;
  last_check_at: string | null;
  one_off_at: string | null; // losse, ingeplande test ("Test inplannen")
}

export function checkDetailsOf(site: Pick<Site, "check_details">): CheckDetails | null {
  if (!site.check_details) return null;
  try {
    return JSON.parse(site.check_details) as CheckDetails;
  } catch {
    return null;
  }
}

export interface Badge {
  label: string;
  tone: "ok" | "warn" | "bad" | "off" | "busy";
}

/** Korte status van de formuliercontrole voor het dashboard. */
export function checkBadge(site: Pick<Site, "check_status" | "check_details">): Badge {
  switch (site.check_status) {
    case "running":
      return { label: "Bezig met controleren…", tone: "busy" };
    case "gravity_forms":
      return (checkDetailsOf(site)?.warnings.length ?? 0) > 0
        ? { label: "Gravity Forms, met aandachtspunten", tone: "warn" }
        : { label: "Gravity Forms gevonden", tone: "ok" };
    case "other_form":
      return (checkDetailsOf(site)?.warnings.length ?? 0) > 0
        ? { label: "Formulier herkend, met aandachtspunten", tone: "warn" }
        : { label: "Formulier herkend", tone: "ok" };
    case "unknown_form":
      return { label: "Onbekend formulier", tone: "warn" };
    case "no_form":
      return { label: "Geen formulier gevonden", tone: "bad" };
    case "page_error":
      return { label: "Pagina niet bereikbaar", tone: "bad" };
    case "error":
      return { label: "Controle mislukt", tone: "bad" };
    default:
      return { label: "Nog niet gecontroleerd", tone: "off" };
  }
}

/** Korte, leesbare tijd: "Vandaag 14:55", "Gisteren 09:10", "28 nov 10:12" of "28 nov 2025". */
export function formatWhen(iso: string | null, now = new Date()): string {
  if (!iso) return "";
  const date = new Date(iso);
  const time = date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
  const day = (d: Date) => d.toLocaleDateString("sv-SE");
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (day(date) === day(now)) return `Vandaag ${time}`;
  if (day(date) === day(yesterday)) return `Gisteren ${time}`;
  if (day(date) === day(tomorrow)) return `Morgen ${time}`;
  const sameYear = date.getFullYear() === now.getFullYear();
  const dayMonth = date.toLocaleDateString("nl-NL", { day: "numeric", month: "short" }).replace(".", "");
  return sameYear ? `${dayMonth} ${time}` : `${dayMonth} ${date.getFullYear()}`;
}

/** Datum en tijd in Nederlandse notatie, bijv. "01-12-2026 13:34". */
export function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" });
}

/** Waar de tool zoekt als er geen afwijkende formulier-URL is ingesteld. */
export const DEFAULT_FORM_PATH = "/contact/";

/** De URL waarop het formulier van deze site getest wordt. */
export function formUrlFor(site: Pick<Site, "domain" | "form_url">): string {
  return site.form_url ?? `https://${site.domain}${DEFAULT_FORM_PATH}`;
}

/** Korte weergave van de formulier-URL: alleen het pad als het op het eigen domein staat. */
export function formUrlLabel(site: Pick<Site, "domain" | "form_url">): string {
  const url = new URL(formUrlFor(site));
  return url.hostname === site.domain ? url.pathname + url.search : url.href;
}

/** Leesbare planning, bijv. "Werkdagen, willekeurig 09:00–17:00". */
export function scheduleLabel(
  site: Pick<Site, "schedule_type" | "fixed_time" | "window_start" | "window_end" | "frequency">,
): string {
  if (site.frequency === "manual") return "Alleen handmatig";
  const frequency = site.frequency === "daily" ? "Dagelijks" : "Werkdagen";
  return site.schedule_type === "fixed"
    ? `${frequency} om ${site.fixed_time}`
    : `${frequency}, willekeurig ${site.window_start}–${site.window_end}`;
}
