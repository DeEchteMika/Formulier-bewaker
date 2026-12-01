// Formuliertest: pagina openen, formulier invullen met testgegevens, versturen en het resultaat aflezen.

import type { Browser, Page, Response } from "playwright";
import { readOutcome } from "./analyze-page.ts";
import { newContext } from "./browser.ts";
import { type CheckDetails, type CheckStatus, httpReason, openPage, redirectNote, screenshot } from "./check.ts";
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
  screenshotBefore: boolean;
  screenshotAfter: boolean;
}

export interface FormTestOptions extends TestData {
  url: string;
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
      const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
      return { error: `Veld "${name}" kon niet worden ingevuld (${reason}).` };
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

/** Opent het formulier, vult het in, verstuurt het en kijkt of het gelukt is. */
export async function runFormTest(browser: Browser, options: FormTestOptions): Promise<FormTestResult> {
  const { url, submitTimeoutMs = 20_000 } = options;
  const data: TestData = { testCode: options.testCode, email: options.email };
  const context = await newContext(browser);
  const page = await context.newPage();

  let check: FormTestResult["check"] = null;
  const result = (partial: Partial<FormTestResult> & Pick<FormTestResult, "outcome" | "message">): FormTestResult => ({
    check,
    failedStep: null,
    formType: null,
    filled: [],
    confirmation: null,
    submitted: false,
    screenshotBefore: false,
    screenshotAfter: false,
    ...partial,
  });

  try {
    // 1. Pagina openen
    const opened = await openPage(page, url);
    if (!opened.ok) {
      check = { status: "page_error", message: opened.message, details: null };
      return result({
        outcome: "page_error",
        failedStep: "page",
        message: opened.message,
        screenshotAfter: opened.httpStatus !== null ? await screenshot(page, options.screenshotAfter) : false,
      });
    }

    // 2. Formulier zoeken
    const detection = await detectForm(page, url);
    const formType = detection.type;
    {
      const { type, message, ...rest } = detection;
      check = {
        status: type,
        message: message + redirectNote(url, opened.finalUrl),
        details: { ...rest, requestedUrl: url, finalUrl: opened.finalUrl, httpStatus: opened.httpStatus },
      };
    }
    if (detection.type === "no_form" || detection.type === "unknown_form" || detection.formIndex === null) {
      return result({
        outcome: "not_submitted",
        failedStep: "find_form",
        formType,
        message: `Niet verstuurd. ${detection.message}`,
        screenshotAfter: await screenshot(page, options.screenshotAfter),
      });
    }

    if (hasVisibleCaptcha(detection.spamProtection)) {
      const captcha = detection.spamProtection.filter((s) => /reCAPTCHA|hCaptcha|Turnstile/.test(s)).join(", ");
      return result({
        outcome: "not_submitted",
        failedStep: "submit",
        formType,
        message: `Niet verstuurd: er staat een captcha op het formulier (${captcha}). De tool omzeilt die niet.`,
        screenshotAfter: await screenshot(page, options.screenshotAfter),
      });
    }
    const unfillable = detection.fields.filter((f) => f.required && !f.fillable);
    if (unfillable.length > 0) {
      const list = unfillable.map((f) => `"${f.label || f.type}"`).join(", ");
      return result({
        outcome: "not_submitted",
        failedStep: "fill",
        formType,
        message: `Niet verstuurd: verplicht veld ${list} kan de tool niet invullen.`,
        screenshotAfter: await screenshot(page, options.screenshotAfter),
      });
    }

    // 3. Invullen
    const fill = await fillFields(page, detection.fields, data);
    if ("error" in fill) {
      return result({
        outcome: "not_submitted",
        failedStep: "fill",
        formType,
        message: `Niet verstuurd: ${fill.error}`,
        screenshotAfter: await screenshot(page, options.screenshotAfter),
      });
    }
    const screenshotBefore = await screenshot(page, options.screenshotBefore);

    // 4. Versturen
    const before = await page.evaluate(readOutcome, { formIndex: detection.formIndex, gfFormId: detection.formId });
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
      const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
      return result({
        outcome: "not_submitted",
        failedStep: "submit",
        formType,
        filled: fill.filled,
        message: `Niet verstuurd: de verzendknop werkte niet (${reason}).`,
        screenshotBefore,
        screenshotAfter: await screenshot(page, options.screenshotAfter),
      });
    }

    // 5. Resultaat aflezen
    const start = Date.now();
    let decided: Pick<FormTestResult, "outcome" | "message" | "confirmation" | "failedStep"> | null = null;
    while (!decided && Date.now() - start < submitTimeoutMs) {
      await page.waitForTimeout(500);
      let state;
      try {
        state = await page.evaluate(readOutcome, { formIndex: detection.formIndex, gfFormId: detection.formId });
      } catch {
        continue; // pagina laadt nog (navigatie bezig)
      }
      const status = navigationStatus as number | null;
      const newLines = lines(state.text).filter((line) => !beforeLines.has(line));
      const urlChanged = state.url !== before.url;

      if (status !== null && status >= 400) {
        decided = {
          outcome: "rejected",
          failedStep: "submit",
          confirmation: null,
          message: `Verstuurd, maar de server gaf HTTP ${status} (${httpReason(status)}).`,
        };
      } else if (state.gfConfirmation) {
        decided = {
          outcome: "confirmed",
          failedStep: null,
          confirmation: state.gfConfirmation,
          message: `Verstuurd. Bevestiging: ${quote(state.gfConfirmation)}`,
        };
      } else if (state.gfErrors.length > 0) {
        decided = {
          outcome: "rejected",
          failedStep: "submit",
          confirmation: null,
          message: `Het formulier weigerde de inzending: ${quote(state.gfErrors.join(" · "))}`,
        };
      } else if (newLines.some((line) => THANKS.test(line))) {
        const thanks = newLines.find((line) => THANKS.test(line))!;
        decided = { outcome: "confirmed", failedStep: null, confirmation: thanks, message: `Verstuurd. Bevestiging: ${quote(thanks)}` };
      } else if (urlChanged && SUCCESS_URL.test(state.url)) {
        decided = {
          outcome: "confirmed",
          failedStep: null,
          confirmation: null,
          message: `Verstuurd. Doorgestuurd naar ${state.url}.`,
        };
      } else if (newLines.some((line) => ERRORS.test(line))) {
        const error = newLines.find((line) => ERRORS.test(line))!;
        decided = { outcome: "rejected", failedStep: "submit", confirmation: null, message: `Het formulier gaf een fout: ${quote(error)}` };
      } else if (!urlChanged && state.formPresent && state.invalidFields.length > 0 && Date.now() - start > 2_000) {
        decided = {
          outcome: "rejected",
          failedStep: "submit",
          confirmation: null,
          message: `De browser weigerde te versturen; ongeldig veld: ${state.invalidFields.join(", ")}.`,
        };
      }
    }
    page.off("response", onResponse);

    await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
    const screenshotAfter = await screenshot(page, options.screenshotAfter);

    if (!decided) {
      decided = {
        outcome: "unconfirmed",
        failedStep: null,
        confirmation: null,
        message: `Verstuurd, maar binnen ${Math.round(submitTimeoutMs / 1000)} seconden geen bevestiging of foutmelding gezien.`,
      };
    }
    return {
      ...decided,
      check,
      message: decided.message + redirectNote(url, opened.finalUrl),
      formType,
      filled: fill.filled,
      submitted: true,
      screenshotBefore,
      screenshotAfter,
    };
  } finally {
    await context.close();
  }
}
