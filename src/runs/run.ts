// Een testinzending zoals hij in de database staat, plus hulpfuncties om hem te tonen.

import type { FailedStep, FilledField, SubmitOutcome } from "../forms/submit.ts";
import type { Badge } from "../sites/site.ts";

export type RunStatus = "running" | "submitted" | "waiting_for_mail" | "passed" | "failed";
export type Trigger = "manual" | "scheduled";

export interface TestRun {
  id: number;
  site_id: number;
  triggered_by: Trigger;
  test_code: string;
  form_url: string;
  started_at: string;
  submitted_at: string | null;
  finished_at: string | null;
  status: RunStatus;
  submit_outcome: SubmitOutcome | null;
  form_type: string | null;
  failed_step: FailedStep | "mail" | null;
  message: string | null;
  confirmation_text: string | null;
  filled_fields: string | null; // JSON van FilledField[]
  screenshot_before: string | null;
  screenshot_after: string | null;
  mail_received_at: string | null;
  alert_sent_at: string | null;
  scheduled_for: string | null; // gepland moment (alleen bij geplande tests)
}

/**
 * "Handmatig" (Nu testen), "Ingepland" (losse test via Test inplannen) of "Gepland" (vaste planning),
 * met "(ingehaald)" als de test meer dan 15 minuten later liep dan gepland (computer stond uit).
 */
export function triggerLabel(run: Pick<TestRun, "triggered_by" | "scheduled_for" | "started_at">): string {
  if (!run.scheduled_for) return TRIGGER_LABELS[run.triggered_by];
  const base = run.triggered_by === "manual" ? "Ingepland" : "Gepland";
  const late = new Date(run.started_at).getTime() - new Date(run.scheduled_for).getTime() > 15 * 60_000;
  return late ? `${base} (ingehaald)` : base;
}

/** Herkenbare code die in het formulier wordt gezet, bijv. "PDK-FORMTEST-2026-12-01-R17". */
export function testCodeFor(date: Date, runId: number): string {
  return `PDK-FORMTEST-${date.toLocaleDateString("sv-SE")}-R${runId}`;
}

export function filledFieldsOf(run: Pick<TestRun, "filled_fields">): FilledField[] {
  if (!run.filled_fields) return [];
  try {
    return JSON.parse(run.filled_fields) as FilledField[];
  } catch {
    return [];
  }
}

export function runBadge(run: Pick<TestRun, "status" | "submit_outcome">): Badge {
  switch (run.status) {
    case "running":
      return { label: "Bezig…", tone: "busy" };
    case "waiting_for_mail":
      return { label: "Wacht op mail", tone: "busy" };
    case "passed":
      return { label: "Geslaagd", tone: "ok" };
    case "failed":
      return run.submit_outcome === "not_submitted" || run.submit_outcome === "page_error"
        ? { label: "Niet verstuurd", tone: "bad" }
        : { label: "Mislukt", tone: "bad" };
    case "submitted":
      return run.submit_outcome === "confirmed"
        ? { label: "Verstuurd", tone: "ok" }
        : { label: "Verstuurd, geen bevestiging", tone: "warn" };
  }
}

export type Tone = Badge["tone"];

/** Kleur van een test in overzichten: groen = gelukt, oranje = twijfel, rood = mislukt. */
export function runTone(run: Pick<TestRun, "status" | "submit_outcome">): Tone {
  return runBadge(run).tone;
}

export interface DayCell {
  day: string; // JJJJ-MM-DD
  tone: Tone | "none";
  title: string; // tooltip, bijv. "28 nov: Verstuurd"
}

/** De laatste `days` dagen t/m vandaag (lokale tijd), oudste eerst. */
export function lastDays(days = 30, now = new Date()): { key: string; label: string }[] {
  const result: { key: string; label: string }[] = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = new Date(now);
    date.setDate(now.getDate() - offset);
    result.push({
      key: date.toLocaleDateString("sv-SE"),
      label: date.toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, ""),
    });
  }
  return result;
}

/** Eén cel per dag: de uitkomst van de laatste test van die dag, of "none" als er niet getest is. */
export function dayCells(
  days: { key: string; label: string }[],
  perDay: Map<string, Pick<TestRun, "status" | "submit_outcome">> | undefined,
): DayCell[] {
  return days.map(({ key, label }) => {
    const run = perDay?.get(key);
    return run
      ? { day: key, tone: runTone(run), title: `${label}: ${runBadge(run).label}` }
      : { day: key, tone: "none", title: `${label}: geen test` };
  });
}

/** Korte samenvatting voor schermlezers, bijv. "30 dagen: 12 gelukt, 1 mislukt, 17 dagen zonder test". */
export function daySummary(cells: DayCell[]): string {
  const count = (tone: DayCell["tone"]) => cells.filter((c) => c.tone === tone).length;
  const parts = [`${count("ok")} gelukt`];
  if (count("warn")) parts.push(`${count("warn")} twijfel`);
  if (count("bad")) parts.push(`${count("bad")} mislukt`);
  parts.push(`${count("none")} dagen zonder test`);
  return `${cells.length} dagen: ${parts.join(", ")}`;
}

export function submittedLabel(run: Pick<TestRun, "status" | "submit_outcome">): string {
  if (run.status === "running") return "…";
  switch (run.submit_outcome) {
    case "confirmed":
      return "Ja, bevestigd";
    case "unconfirmed":
      return "Ja, geen bevestiging";
    case "rejected":
      return "Geweigerd";
    default:
      return "Nee";
  }
}

/** "45 s", "1 min 20 s", "16 min". */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest && minutes < 10 ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/** Kort label voor de kolom "Mail". "—" = (nog) niet gecontroleerd of niet van toepassing. */
export function mailLabel(
  run: Pick<TestRun, "status" | "mail_received_at" | "submitted_at" | "failed_step">,
): string {
  if (run.mail_received_at) {
    const after = run.submitted_at
      ? ` na ${formatDuration(new Date(run.mail_received_at).getTime() - new Date(run.submitted_at).getTime())}`
      : "";
    return run.status === "failed" ? `Te laat${after}` : `Ontvangen${after}`;
  }
  if (run.status === "waiting_for_mail") return "Wacht…";
  if (run.status === "failed" && run.failed_step === "mail") return "Niet ontvangen";
  return "—";
}

/** Reden die in een overzicht onder de uitkomst staat: alleen als er iets misging of onduidelijk is. */
export function runReason(run: Pick<TestRun, "status" | "submit_outcome" | "message">): string | null {
  if (run.status === "failed") return run.message;
  if (run.status === "submitted" && run.submit_outcome === "unconfirmed") return "Geen bevestiging op de pagina gezien.";
  return null;
}

export const TRIGGER_LABELS: Record<Trigger, string> = { manual: "Handmatig", scheduled: "Gepland" };

export const STEP_LABELS: Record<string, string> = {
  page: "Pagina openen",
  find_form: "Formulier zoeken",
  fill: "Invullen",
  submit: "Versturen",
  mail: "Mail controleren",
};
