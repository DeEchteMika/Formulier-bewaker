// Formuliertest: pagina openen, formulier invullen met testgegevens, versturen en het resultaat aflezen.
// Weigert het formulier de inzending (bijv. "e-mailadres ongeldig"), dan volgt één tweede poging met het reserve-adres.

import type { Browser, Page, Response } from "playwright";
import { readOutcome } from "./analyze-page.ts";
import { newContext } from "./browser.ts";
import { type CheckDetails, type CheckStatus, httpReason, type OpenResult, openPage, redirectNote, screenshot } from "./check.ts";
import { type DetectedField, type Detection, detectForm, hasVisibleCaptcha } from "./detect.ts";
import { ROLE_LABELS, shouldFill, type TestData, valueFor } from "./fields.ts";

/**
 * confirmed:     verstuurd en een bevestiging gezien (bedanktekst, GF-bevestiging, succes-URL).
 * unconfirmed:   verstuurd, maar geen bevestiging en geen fout gezien.
 * rejected:      verstuurd, maar het formulier of de server gaf een fout.
 * not_submitted: niet verstuurd (geen/onbekend formulier, captcha, veld niet in te vullen).
 * page_error:    pagina niet bereikbaar.
 */
export type SubmitOutcome = "confirmed" | "unconfirmed" | "rejected" | "not_submitted" | "page_error";
export type FailedStep = "page" | "find_form" | "fill" | "submit";

export interface FilledField {
  label: string;
  role: string;
  value: string;
}

export interface FormTestResult {
  /** Wat de tool op de pagina aantrof; daarmee wordt ook de formuliercontrole van de site bijgewerkt. */
  check: { status: CheckStatus; message: string; details: CheckDetails | null } | null;
  outcome: SubmitOutcome;
  failedStep: FailedStep | null;
  message: string;
  formType: Detection["type"] | null;
  filled: FilledField[];
  confirmation: string | null;
  submitted: boolean;
  /** Aantal keer dat het formulier is verstuurd (1, of 2 bij een tweede poging). */
  attempts: number;
  screenshotBefore: boolean;
  screenshotAfter: boolean;
}

export interface FormTestOptions extends TestData {
  url: string;
  /** Reserve-adres voor een tweede poging als het formulier de inzending weigert. */
  fallbackEmail?: string;
  screenshotBefore?: string;
  screenshotAfter?: string;
  /** Hoe lang de tool na het versturen op een bevestiging of fout wacht. */
  submitTimeoutMs?: number;
}

const THANKS =
  /bedankt|dank je|dank u|dankjewel|dankuwel|is verzonden|is verstuurd|succesvol|in goede orde ontvangen|hebben (uw|je) (bericht|aanvraag) ontvangen|thank you|thanks|has been sent|was sent|successfully/i;
const ERRORS =
  /mislukt|niet verzonden|niet verstuurd|ging (er )?iets (mis|fout)|er is een fout|foutmelding|ongeldig|is verplicht|probeer het (later )?opnieuw|failed|invalid|is required|went wrong|error/i;
const SUCCESS_URL = /bedankt|thank|success|verzonden|verstuurd|sent=|status=ok|submitted/i;

function lines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
}

// Gewone aanhalingstekens: krullende tekens worden in de Windows-terminal verkeerd getoond.
const quote = (text: string, max = 200) => `"${text.length > max ? `${text.slice(0, max)}...` : text}"`;

const firstLine = (error: unknown) => (error instanceof Error ? error.message.split("\n")[0] : String(error));

/** Vult de velden in. Geeft de ingevulde waarden terug, of een foutmelding als een veld niet lukt. */
async function fillFields(
  page: Page,
  fields: DetectedField[],
  data: TestData,
): Promise<{ filled: FilledField[] } | { error: string }> {
  const hasCodeField = fields.some((f) => (f.role === "message" || f.role === "subject") && f.fillable);
  const filled: FilledField[] = [];

  for (const field of fields) {
    if (!shouldFill(field.role, field.required)) continue;
    const locator = page.locator(`[data-pdk-input="${field.key}"]`);
    const name = field.label || field.type;

    try {
      if (field.role === "choice" && field.type === "select") {
        const option = field.options.find((o) => o.value !== "");
        if (!option) return { error: `Keuzelijst "${name}" heeft geen opties.` };
        await locator.selectOption(option.value, { timeout: 5_000 });
        filled.push({ label: name, role: ROLE_LABELS.choice, value: option.label });
      } else if (field.role === "choice" || field.role === "consent") {
        // Toestemming: alle vakjes aanvinken. Andere keuze: alleen de eerste optie.
        const options = field.role === "consent" ? field.options : field.options.slice(0, 1);
        for (const option of options) {
          await check(page, option.key);
        }
        filled.push({ label: name, role: ROLE_LABELS[field.role], value: options.map((o) => o.label || "aangevinkt").join(", ") });
      } else {
        const value = valueFor(field.role, data, !hasCodeField);
        await locator.fill(value, { timeout: 5_000 });
        filled.push({ label: name, role: ROLE_LABELS[field.role], value });
      }
    } catch (error) {
      return { error: `Veld "${name}" kon niet worden ingevuld (${firstLine(error)}).` };
    }
  }
  return { filled };
}

/** Vinkt een vakje/rondje aan. Mooi vormgegeven vakjes verbergen het echte vakje; dan via het label of direct. */
async function check(page: Page, key: string): Promise<void> {
  const input = page.locator(`[data-pdk-input="${key}"]`);
  try {
    await input.check({ timeout: 2_000 });
    return;
  } catch {
    // val terug op het label
  }
  const id = await input.getAttribute("id");
  if (id) {
    const label = page.locator(`label[for="${id}"]`);
    if ((await label.count()) > 0) {
      await label.first().click({ timeout: 2_000 });
      if (await input.isChecked()) return;
    }
  }
  await input.evaluate((el) => {
    const box = el as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

/** Klikt op de verzendknop van het formulier (of verstuurt het formulier direct als er geen knop is). */
async function clickSubmit(page: Page, detection: Detection): Promise<void> {
  const form = page.locator(`[data-pdk-form="${detection.formIndex}"]`);
  const selectors =
    detection.formId !== null
      ? `#gform_submit_button_${detection.formId}, .gform_button, input[type="submit"], button[type="submit"]`
      : 'button[type="submit"], input[type="submit"], button:not([type])';
  const button = form.locator(selectors).filter({ visible: true }).first();
  if ((await button.count()) > 0) {
    await button.click({ timeout: 10_000 });
  } else {
    await form.evaluate((el) => (el as HTMLFormElement).requestSubmit());
  }
}

type Attempt = Omit<FormTestResult, "check" | "attempts"> & {
  /** true = het formulier weigerde de invoer (validatie): een tweede poging met ander e-mailadres heeft zin. */
  retryable: boolean;
  detection: Detection | null;
};

/** Eén poging op een pagina die al open staat: formulier zoeken, invullen, versturen, resultaat aflezen. */
async function attemptSubmit(
  page: Page,
  url: string,
  data: TestData,
  options: FormTestOptions,
  submitTimeoutMs: number,
): Promise<Attempt> {
  const base = {
    failedStep: null,
    formType: null,
    filled: [],
    confirmation: null,
    submitted: false,
    screenshotBefore: false,
    screenshotAfter: false,
    retryable: false,
    detection: null,
  };
  const stop = async (
    partial: Partial<Attempt> & Pick<Attempt, "outcome" | "message" | "failedStep">,
  ): Promise<Attempt> => ({ ...base, ...partial, screenshotAfter: await screenshot(page, options.screenshotAfter) });

  // Formulier zoeken
  const detection = await detectForm(page, url);
  const formType = detection.type;
  if (detection.type === "no_form" || detection.type === "unknown_form" || detection.formIndex === null) {
    return stop({ outcome: "not_submitted", failedStep: "find_form", formType, detection, message: `Niet verstuurd. ${detection.message}` });
  }
  if (hasVisibleCaptcha(detection.spamProtection)) {
    const captcha = detection.spamProtection.filter((s) => /reCAPTCHA|hCaptcha|Turnstile/.test(s)).join(", ");
    return stop({
      outcome: "not_submitted",
      failedStep: "submit",
      formType,
      detection,
      message: `Niet verstuurd: er staat een captcha op het formulier (${captcha}). De tool omzeilt die niet.`,
    });
  }
  const unfillable = detection.fields.filter((f) => f.required && !f.fillable);
  if (unfillable.length > 0) {
    const list = unfillable.map((f) => `"${f.label || f.type}"`).join(", ");
    return stop({
      outcome: "not_submitted",
      failedStep: "fill",
      formType,
      detection,
      message: `Niet verstuurd: verplicht veld ${list} kan de tool niet invullen.`,
    });
  }

  // Invullen
  const fill = await fillFields(page, detection.fields, data);
  if ("error" in fill) {
    return stop({ outcome: "not_submitted", failedStep: "fill", formType, detection, message: `Niet verstuurd: ${fill.error}` });
  }
  const screenshotBefore = await screenshot(page, options.screenshotBefore);

  // Versturen
  const outcomeArgs = { formIndex: detection.formIndex, gfFormId: detection.formId };
  const before = await page.evaluate(readOutcome, outcomeArgs);
  const beforeLines = new Set(lines(before.text));
  let navigationStatus: number | null = null;
  const onResponse = (response: Response) => {
    if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) {
      navigationStatus = response.status();
    }
  };
  page.on("response", onResponse);

  try {
    await clickSubmit(page, detection);
  } catch (error) {
    page.off("response", onResponse);
    return stop({
      outcome: "not_submitted",
      failedStep: "submit",
      formType,
      detection,
      filled: fill.filled,
      screenshotBefore,
      message: `Niet verstuurd: de verzendknop werkte niet (${firstLine(error)}).`,
    });
  }

  // Resultaat aflezen
  type Decision = Pick<Attempt, "outcome" | "message" | "confirmation" | "failedStep" | "retryable">;
  const start = Date.now();
  let decided: Decision | null = null;
  while (!decided && Date.now() - start < submitTimeoutMs) {
    await page.waitForTimeout(500);
    let state;
    try {
      state = await page.evaluate(readOutcome, outcomeArgs);
    } catch {
      continue; // pagina laadt nog (navigatie bezig)
    }
    const status = navigationStatus as number | null;
    const newLines = lines(state.text).filter((line) => !beforeLines.has(line));
    const urlChanged = state.url !== before.url;
    const rejected = (message: string, retryable: boolean): Decision => ({
      outcome: "rejected",
      failedStep: "submit",
      confirmation: null,
      message,
      retryable,
    });
    const confirmed = (message: string, confirmation: string | null): Decision => ({
      outcome: "confirmed",
      failedStep: null,
      confirmation,
      message,
      retryable: false,
    });

    if (status !== null && status >= 400) {
      // Bij een serverfout kan de inzending toch zijn opgeslagen: dan niet opnieuw proberen (geen dubbele lead).
      decided = rejected(`Verstuurd, maar de server gaf HTTP ${status} (${httpReason(status)}).`, false);
    } else if (state.gfConfirmation) {
      decided = confirmed(`Verstuurd. Bevestiging: ${quote(state.gfConfirmation)}`, state.gfConfirmation);
    } else if (state.gfErrors.length > 0) {
      decided = rejected(`Het formulier weigerde de inzending. ${state.gfErrors.join("; ")}`, true);
    } else if (newLines.some((line) => THANKS.test(line))) {
      const thanks = newLines.find((line) => THANKS.test(line))!;
      decided = confirmed(`Verstuurd. Bevestiging: ${quote(thanks)}`, thanks);
    } else if (urlChanged && SUCCESS_URL.test(state.url)) {
      decided = confirmed(`Verstuurd. Doorgestuurd naar ${state.url}.`, null);
    } else if (newLines.some((line) => ERRORS.test(line))) {
      decided = rejected(`Het formulier gaf een fout: ${quote(newLines.find((line) => ERRORS.test(line))!)}`, true);
    } else if (!urlChanged && state.formPresent && state.invalidFields.length > 0 && Date.now() - start > 2_000) {
      decided = rejected(`De browser weigerde te versturen; ongeldig veld: ${state.invalidFields.join(", ")}.`, true);
    }
  }
  page.off("response", onResponse);

  await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
  const screenshotAfter = await screenshot(page, options.screenshotAfter);

  decided ??= {
    outcome: "unconfirmed",
    failedStep: null,
    confirmation: null,
    retryable: false,
    message: `Verstuurd, maar binnen ${Math.round(submitTimeoutMs / 1000)} seconden geen bevestiging of foutmelding gezien.`,
  };
  return { ...base, ...decided, formType, detection, filled: fill.filled, submitted: true, screenshotBefore, screenshotAfter };
}

function checkFrom(detection: Detection, url: string, opened: Extract<OpenResult, { ok: true }>): FormTestResult["check"] {
  const { type, message, ...rest } = detection;
  return {
    status: type,
    message: message + redirectNote(url, opened.finalUrl),
    details: { ...rest, requestedUrl: url, finalUrl: opened.finalUrl, httpStatus: opened.httpStatus },
  };
}

/** Opent het formulier, vult het in, verstuurt het en kijkt of het gelukt is (met zo nodig één tweede poging). */
export async function runFormTest(browser: Browser, options: FormTestOptions): Promise<FormTestResult> {
  const { url, submitTimeoutMs = 20_000, fallbackEmail } = options;
  const context = await newContext(browser);
  const page = await context.newPage();

  try {
    const opened = await openPage(page, url);
    if (!opened.ok) {
      return {
        check: { status: "page_error", message: opened.message, details: null },
        outcome: "page_error",
        failedStep: "page",
        message: opened.message,
        formType: null,
        filled: [],
        confirmation: null,
        submitted: false,
        attempts: 0,
        screenshotBefore: false,
        screenshotAfter: opened.httpStatus !== null ? await screenshot(page, options.screenshotAfter) : false,
      };
    }

    const first = await attemptSubmit(page, url, { testCode: options.testCode, email: options.email }, options, submitTimeoutMs);
    const check = first.detection ? checkFrom(first.detection, url, opened) : null;
    const finish = (attempt: Attempt, attempts: number, message: string): FormTestResult => {
      const { retryable: _retryable, detection: _detection, ...rest } = attempt;
      return { ...rest, check, attempts, message: message + redirectNote(url, opened.finalUrl) };
    };

    const canRetry =
      first.outcome === "rejected" && first.retryable && fallbackEmail !== undefined && fallbackEmail !== options.email;
    if (!canRetry) return finish(first, first.submitted ? 1 : 0, first.message);

    // Tweede poging: pagina opnieuw laden en alles opnieuw invullen, nu met het reserve-adres.
    const reopened = await openPage(page, url);
    if (!reopened.ok) {
      return finish(first, 1, `${first.message} Tweede poging niet mogelijk: ${reopened.message}`);
    }
    const second = await attemptSubmit(page, url, { testCode: options.testCode, email: fallbackEmail }, options, submitTimeoutMs);
    return finish(
      second,
      1 + (second.submitted ? 1 : 0),
      `Eerste poging met ${options.email} geweigerd: ${first.message} Tweede poging met ${fallbackEmail}: ${second.message}`,
    );
  } finally {
    await context.close();
  }
}
