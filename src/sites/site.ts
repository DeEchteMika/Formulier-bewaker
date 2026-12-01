// Een site zoals hij in de database staat, plus hulpfuncties om hem te tonen.

export type ScheduleType = "fixed" | "window";
export type Frequency = "daily" | "weekdays";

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
  const frequency = site.frequency === "daily" ? "Dagelijks" : "Werkdagen";
  return site.schedule_type === "fixed"
    ? `${frequency} om ${site.fixed_time}`
    : `${frequency}, willekeurig ${site.window_start}–${site.window_end}`;
}
