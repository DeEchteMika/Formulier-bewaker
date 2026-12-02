// Eén gedeelde, onzichtbare Chromium-browser. Wordt pas gestart bij de eerste controle.

import { type Browser, type BrowserContext, chromium } from "playwright";
import { VERSION } from "../version.ts";

let browserPromise: Promise<Browser> | null = null;

export function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true }).then((browser) => {
      // Crasht de browser, dan start de volgende controle een nieuwe.
      browser.on("disconnected", () => {
        browserPromise = null;
      });
      return browser;
    });
    browserPromise.catch(() => {
      browserPromise = null;
    });
  }
  return browserPromise;
}

/**
 * Nieuw, schoon browservenster (geen cookies van eerdere controles).
 * De user-agent noemt de tool, zodat testbezoeken in serverlogs herkenbaar zijn.
 */
export async function newContext(browser: Browser): Promise<BrowserContext> {
  const userAgent =
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ` +
    `Chrome/${browser.version()} Safari/537.36 PDK-Formulier-bewaker/${VERSION}`;
  return browser.newContext({ userAgent, locale: "nl-NL", viewport: { width: 1280, height: 900 } });
}

export async function closeBrowser(): Promise<void> {
  if (!browserPromise) return;
  const browser = await browserPromise.catch(() => null);
  browserPromise = null;
  await browser?.close();
}
