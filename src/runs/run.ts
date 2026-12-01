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

/** Kort label voor de kolom "Mail". "—" = (nog) niet gecontroleerd of niet van toepassing. */
export function mailLabel(run: Pick<TestRun, "status" | "mail_received_at">): string {
  if (run.mail_received_at) return "Ontvangen";
  if (run.status === "waiting_for_mail") return "Wacht…";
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
