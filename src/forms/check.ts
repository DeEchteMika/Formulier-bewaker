// Formuliercontrole: pagina openen, formulier herkennen, screenshot maken.

import type { Browser } from "playwright";
import { newContext } from "./browser.ts";
import { type Detection, detectForm } from "./detect.ts";

export type CheckStatus = "gravity_forms" | "unknown_form" | "no_form" | "page_error";

export interface CheckDetails extends Omit<Detection, "type" | "message"> {
  requestedUrl: string;
  finalUrl: string | null; // waar de browser uitkwam (na doorverwijzingen)
  httpStatus: number | null;
}

export interface CheckResult {
  status: CheckStatus;
  message: string;
  details: CheckDetails;
  screenshotTaken: boolean;
}

const PAGE_TIMEOUT_MS = 30_000;

/** Vertaalt een browserfout naar een begrijpelijke oorzaak. */
export function describeNavigationError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/Timeout/i.test(text)) return "Geen antwoord binnen 30 seconden.";
  if (/ERR_NAME_NOT_RESOLVED/.test(text)) return "Het domein bestaat niet of is niet te vinden (DNS).";
  if (/ERR_CONNECTION_REFUSED/.test(text)) return "De server weigert de verbinding.";
  if (/ERR_CONNECTION_(RESET|CLOSED)|ERR_EMPTY_RESPONSE/.test(text)) return "De server verbrak de verbinding.";
  if (/ERR_CERT_|SSL/.test(text)) return "Het SSL-certificaat van de site is ongeldig.";
  if (/ERR_TOO_MANY_REDIRECTS/.test(text)) return "De pagina blijft doorverwijzen (redirect-lus).";
  if (/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/.test(text)) return "Deze computer heeft geen internetverbinding.";
  return `De pagina kon niet geladen worden (${text.split("\n")[0]}).`;
}

function httpReason(status: number): string {
  if (status === 401) return "de pagina vraagt een wachtwoord";
  if (status === 403) return "toegang geweigerd";
  if (status === 404) return "pagina niet gevonden";
  if (status >= 500) return "fout op de server";
  return "fout";
}

const emptyDetails = (url: string): CheckDetails => ({
  requestedUrl: url,
  finalUrl: null,
  httpStatus: null,
  formId: null,
  formTitle: null,
  fields: [],
  spamProtection: [],
  warnings: [],
  plugin: null,
});

/** Opent de URL en bepaalt welk formulier er staat. Slaat een screenshot op als screenshotFile is opgegeven. */
export async function checkForm(browser: Browser, url: string, screenshotFile?: string): Promise<CheckResult> {
  const context = await newContext(browser);
  const page = await context.newPage();
  let screenshotTaken = false;

  const takeScreenshot = async () => {
    if (!screenshotFile) return;
    try {
      await page.screenshot({ path: screenshotFile, fullPage: true, type: "jpeg", quality: 60, timeout: 15_000 });
      screenshotTaken = true;
    } catch {
      // Geen screenshot is geen reden om de controle te laten mislukken.
    }
  };

  try {
    let response;
    try {
      response = await page.goto(url, { waitUntil: "load", timeout: PAGE_TIMEOUT_MS });
    } catch (error) {
      return { status: "page_error", message: describeNavigationError(error), details: emptyDetails(url), screenshotTaken };
    }

    const httpStatus = response?.status() ?? null;
    const finalUrl = page.url();

    if (httpStatus !== null && httpStatus >= 400) {
      await takeScreenshot();
      return {
        status: "page_error",
        message: `De pagina gaf HTTP ${httpStatus} (${httpReason(httpStatus)}): ${url}`,
        details: { ...emptyDetails(url), finalUrl, httpStatus },
        screenshotTaken,
      };
    }

    // Geef scripts (bijv. formulieren die later laden) nog even de tijd.
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});

    const detection = await detectForm(page, url);
    await takeScreenshot();

    let message = detection.message;
    if (finalUrl !== url && new URL(finalUrl).pathname !== new URL(url).pathname) {
      message += ` (Doorverwezen naar ${finalUrl}.)`;
    }

    const { type, message: _message, ...rest } = detection;
    return {
      status: type,
      message,
      details: { ...rest, requestedUrl: url, finalUrl, httpStatus },
      screenshotTaken,
    };
  } finally {
    await context.close();
  }
}
