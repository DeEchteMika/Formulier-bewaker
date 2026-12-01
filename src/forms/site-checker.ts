// Verbindt de formuliercontrole met de database: controle uitvoeren, resultaat en screenshot opslaan.

import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import type { Browser } from "playwright";
import type { Db } from "../db/database.ts";
import { getSite, markCheckRunning, saveCheckResult } from "../sites/repository.ts";
import { formUrlFor } from "../sites/site.ts";
import { getBrowser } from "./browser.ts";
import { checkForm } from "./check.ts";
import { JobQueue } from "../queue.ts";

export interface SiteChecker {
  /** Vraagt een formuliercontrole aan; die draait op de achtergrond. */
  request(siteId: number): void;
  idle(): Promise<void>;
}

function timestamp(): string {
  return new Date().toLocaleTimeString("nl-NL");
}

export function createSiteChecker(
  db: Db,
  screenshotDir: string,
  browserProvider: () => Promise<Browser> = getBrowser,
): SiteChecker {
  mkdirSync(screenshotDir, { recursive: true });

  const queue = new JobQueue("Formuliercontrole voor site", async (siteId) => {
    const site = getSite(db, siteId);
    if (!site) return;

    const url = formUrlFor(site);
    const screenshot = `site-${site.id}-${Date.now()}.jpg`;

    try {
      const browser = await browserProvider();
      const result = await checkForm(browser, url, path.join(screenshotDir, screenshot));

      // Site verwijderd tijdens de controle: niets opslaan, screenshot opruimen.
      if (!getSite(db, site.id)) {
        rmSync(path.join(screenshotDir, screenshot), { force: true });
        return;
      }

      // Alleen de laatste screenshot per site bewaren.
      if (site.check_screenshot) rmSync(path.join(screenshotDir, site.check_screenshot), { force: true });

      saveCheckResult(db, site.id, {
        status: result.status,
        message: result.message,
        details: result.details,
        screenshot: result.screenshotTaken ? screenshot : null,
      });
      console.log(`[${timestamp()}] Formuliercontrole ${site.domain}: ${result.message}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
      saveCheckResult(db, site.id, {
        status: "error",
        message: `De controle zelf is mislukt: ${reason}`,
        details: null,
        screenshot: null,
      });
      console.error(`[${timestamp()}] Formuliercontrole ${site.domain} mislukt:`, error);
    }
  });

  return {
    request(siteId) {
      markCheckRunning(db, siteId);
      queue.request(siteId);
    },
    idle: () => queue.idle(),
  };
}
