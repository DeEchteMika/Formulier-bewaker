// Formuliercontrole: pagina openen, formulier herkennen, screenshot maken. Er wordt niets verstuurd.

import type { Browser, Page } from "playwright";
import { newContext } from "./browser.ts";
import { type Detection, detectForm, type FormType } from "./detect.ts";

export type CheckStatus = FormType | "page_error";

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

export function httpReason(status: number): string {
  if (status === 401) return "de pagina vraagt een wachtwoord";
  if (status === 403) return "toegang geweigerd";
  if (status === 404) return "pagina niet gevonden";
  if (status >= 500) return "fout op de server";
  return "fout";
}

export type OpenResult =
  | { ok: true; httpStatus: number | null; finalUrl: string }
  | { ok: false; httpStatus: number | null; finalUrl: string | null; message: string };

/** Opent een pagina en wacht tot hij geladen is. Geeft een leesbare melding als dat niet lukt. */
export async function openPage(page: Page, url: string): Promise<OpenResult> {
  let response;
  try {
    response = await page.goto(url, { waitUntil: "load", timeout: PAGE_TIMEOUT_MS });
  } catch (error) {
    return { ok: false, httpStatus: null, finalUrl: null, message: describeNavigationError(error) };
  }
  const httpStatus = response?.status() ?? null;
  const finalUrl = page.url();
  if (httpStatus !== null && httpStatus >= 400) {
    return {
      ok: false,
      httpStatus,
      finalUrl,
      message: `De pagina gaf HTTP ${httpStatus} (${httpReason(httpStatus)}): ${url}`,
    };
  }
  // Geef scripts (bijv. formulieren die later laden) nog even de tijd.
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  return { ok: true, httpStatus, finalUrl };
}

/** Screenshot van de hele pagina. Mislukt hij, dan is dat geen reden om de controle te laten mislukken. */
export async function screenshot(page: Page, file: string | undefined): Promise<boolean> {
  if (!file) return false;
  try {
    await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 60, timeout: 15_000 });
    return true;
  } catch {
    return false;
  }
}

export function redirectNote(requested: string, final: string): string {
  return new URL(final).pathname !== new URL(requested).pathname ? ` (Doorverwezen naar ${final}.)` : "";
}

const emptyDetails = (url: string): CheckDetails => ({
  requestedUrl: url,
  finalUrl: null,
  httpStatus: null,
  formIndex: null,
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
  try {
    const opened = await openPage(page, url);
    if (!opened.ok) {
      const screenshotTaken = opened.httpStatus !== null ? await screenshot(page, screenshotFile) : false;
      return {
        status: "page_error",
        message: opened.message,
        details: { ...emptyDetails(url), finalUrl: opened.finalUrl, httpStatus: opened.httpStatus },
        screenshotTaken,
      };
    }

    const detection = await detectForm(page, url);
    const screenshotTaken = await screenshot(page, screenshotFile);
    const { type, message, ...rest } = detection;
    return {
      status: type,
      message: message + redirectNote(url, opened.finalUrl),
      details: { ...rest, requestedUrl: url, finalUrl: opened.finalUrl, httpStatus: opened.httpStatus },
      screenshotTaken,
    };
  } finally {
    await context.close();
  }
}
