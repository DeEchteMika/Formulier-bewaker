// Mailcontrole (stap 7): komt de mail van een verstuurde test binnen 15 minuten aan in de testmailbox?
//
// Een verstuurde test krijgt de status 'waiting_for_mail'. Elke minuut zoekt deze controle in de testmailbox
// naar de testcode. Gevonden binnen de termijn → 'passed'. Niet gevonden na de termijn (of te laat) → 'failed'.
// Stond de tool uit, dan wordt bij de volgende ronde alsnog gekeken (met het echte tijdstip van binnenkomst).

import type { Db } from "../db/database.ts";
import { finishMailCheck, listWaitingForMail } from "../runs/repository.ts";
import { formatDuration } from "../runs/run.ts";
import type { Mailbox } from "./mailbox.ts";

export const MAIL_TIMEOUT_MS = 15 * 60_000;
/** Speling voor klokverschil tussen deze computer en de mailserver. */
const CLOCK_MARGIN_MS = 2 * 60_000;

export interface MailChecker {
  tick(now?: Date): Promise<void>;
}

export interface MailCheckerOptions {
  /** Na het afronden van een test (bijv. om een melding te maken). */
  onFinished?: (runId: number) => Promise<void> | void;
  timeoutMs?: number;
  log?: (message: string) => void;
}

export function createMailChecker(db: Db, mailbox: Mailbox, options: MailCheckerOptions = {}): MailChecker {
  const { onFinished, timeoutMs = MAIL_TIMEOUT_MS, log = (m) => console.log(m) } = options;
  const minutes = Math.round(timeoutMs / 60_000);
  let busy = false;

  return {
    async tick(now = new Date()) {
      if (busy) return; // vorige ronde nog bezig (trage mailserver)
      busy = true;
      try {
        const waiting = listWaitingForMail(db);
        if (waiting.length === 0) return;

        const earliest = new Date(Math.min(...waiting.map((r) => new Date(r.submitted_at ?? r.started_at).getTime())));
        let found: Map<string, Date>;
        let mailboxError: string | null = null;
        try {
          found = await mailbox.findCodes(
            waiting.map((r) => r.test_code),
            new Date(earliest.getTime() - CLOCK_MARGIN_MS),
          );
        } catch (error) {
          found = new Map();
          mailboxError = error instanceof Error ? error.message.split("\n")[0]! : String(error);
          log(`Testmailbox (${mailbox.label}) niet bereikbaar: ${mailboxError}`);
        }

        const stamp = `[${now.toLocaleTimeString("nl-NL")}]`;
        for (const run of waiting) {
          const submitted = new Date(run.submitted_at ?? run.started_at);
          const receivedAt = found.get(run.test_code);
          const deadline = submitted.getTime() + timeoutMs;

          if (receivedAt) {
            const after = formatDuration(receivedAt.getTime() - submitted.getTime());
            if (receivedAt.getTime() <= deadline + CLOCK_MARGIN_MS) {
              finishMailCheck(db, run.id, { status: "passed", mailReceivedAt: receivedAt });
              log(`${stamp} Mail voor ${run.test_code} ontvangen na ${after}.`);
            } else {
              finishMailCheck(db, run.id, {
                status: "failed",
                mailReceivedAt: receivedAt,
                message: `De mail kwam te laat binnen: na ${after} (maximaal ${minutes} minuten).`,
              });
              log(`${stamp} Mail voor ${run.test_code} te laat ontvangen (na ${after}).`);
            }
            await onFinished?.(run.id);
          } else if (now.getTime() > deadline) {
            const message = mailboxError
              ? `De testmailbox kon niet worden gecontroleerd (${mailboxError}). Daardoor is niet bekend of de mail is aangekomen.`
              : `Verstuurd, maar binnen ${minutes} minuten geen mail met ${run.test_code} ontvangen in de testmailbox.`;
            finishMailCheck(db, run.id, { status: "failed", mailReceivedAt: null, message });
            log(`${stamp} Geen mail voor ${run.test_code} binnen ${minutes} minuten.`);
            await onFinished?.(run.id);
          }
        }
      } finally {
        busy = false;
      }
    },
  };
}
