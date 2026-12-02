// De webinterface: dashboard, sitepagina en sites toevoegen, wijzigen en aan/uit zetten.

import { readFile } from "node:fs/promises";
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import formbody from "@fastify/formbody";
import { Eta } from "eta";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import type { Db } from "../db/database.ts";
import {
  countTestRuns,
  createSite,
  deleteSite,
  DuplicateDomainError,
  getSite,
  listSites,
  screenshotsOfSite,
  setOneOffAt,
  setSiteEnabled,
  updateSite,
} from "../sites/repository.ts";
import {
  checkBadge,
  checkDetailsOf,
  formatDateTime,
  formatWhen,
  formUrlFor,
  formUrlLabel,
  scheduleLabel,
  type Site,
} from "../sites/site.ts";
import {
  DEFAULT_VALUES,
  type FieldErrors,
  formValuesFrom,
  type FormValues,
  parseSiteForm,
} from "../sites/validation.ts";
import {
  createTestRun,
  dailyRunsPerSite,
  getTestRunWithDomain,
  latestRunPerSite,
  listTestRuns,
  listWaitingForMail,
  runningTestRun,
  type RunWithDomain,
  testRunToday,
} from "../runs/repository.ts";
import {
  dayCells,
  daySummary,
  filledFieldsOf,
  formatDuration,
  lastDays,
  mailLabel,
  runBadge,
  runReason,
  runTone,
  STEP_LABELS,
  submittedLabel,
  triggerLabel,
} from "../runs/run.ts";
import { ROLE_LABELS } from "../forms/fields.ts";
import { ALERT_TONE, type AlertWithDomain, type DeliveryStatus } from "../alerts/alert.ts";
import { countUnread, getAlert, listAlerts, markAllRead, markRead } from "../alerts/repository.ts";
import { formatClock, mailCheckSummary, type MailCheckStatus, mailDeadline } from "../mail/mail-checker.ts";
import { VERSION } from "../version.ts";

const viewsDir = fileURLToPath(new URL("./views", import.meta.url));
const stylesheet = readFileSync(new URL("./public/style.css", import.meta.url), "utf8");

/** Meldingen bovenaan een pagina na een actie (via ?melding=...). */
const NOTICES: Record<string, (domain: string) => string> = {
  added: (d) => `${d} is toegevoegd. De tool kijkt nu of er een formulier staat.`,
  updated: (d) => `${d} is gewijzigd.`,
  updated_check: (d) => `${d} is gewijzigd. De formulier-URL is veranderd, dus de tool controleert opnieuw.`,
  enabled: (d) => `${d} is ingeschakeld.`,
  disabled: (d) => `${d} is uitgeschakeld. De historie blijft bewaard.`,
  check: (d) => `De tool kijkt opnieuw welk formulier er op ${d} staat.`,
  planning: (d) => `De planning van ${d} is opgeslagen.`,
  oneoff: (d) => `Er is een losse test voor ${d} ingepland.`,
  oneoff_cancelled: (d) => `De ingeplande test voor ${d} is geannuleerd.`,
};

/** Velden van de planningspagina; de rest van de site blijft ongewijzigd. */
const PLANNING_FIELDS = ["frequency", "schedule_type", "fixed_time", "window_start", "window_end"] as const;

/** Leest datum + tijd ("2026-12-02", "10:00") als lokale tijd. Geeft null bij ongeldige invoer. */
function parseLocalDateTime(date: string, time: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!d || !t) return null;
  const result = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  return result.getDate() === Number(d[3]) ? result : null; // vangt bijv. 31 februari af
}

export interface ServerOptions {
  /** Start een formuliercontrole op de achtergrond. */
  requestCheck?: (siteId: number) => void;
  /** Start een test (invullen en versturen) op de achtergrond en geeft het id van de test terug. */
  startTest?: (siteId: number) => number;
  /** Map met screenshots van de formuliercontrole. */
  screenshotDir?: string;
  /** Wordt aangeroepen na het toevoegen/wijzigen/aan-uitzetten van een site (planner rekent dan direct opnieuw). */
  onSitesChanged?: () => void;
  /** Welke kanalen voor meldingen zijn ingesteld (voor de uitleg op de meldingenpagina). */
  alertChannels?: { slack: boolean; mail: boolean };
  /** Stand van de mailcontrole; ontbreekt of geeft null = mailcontrole uit. */
  mailStatus?: () => MailCheckStatus | null;
}

const DELIVERY_LABELS: Record<DeliveryStatus, string> = {
  off: "",
  pending: "wordt verstuurd",
  sent: "verstuurd",
  failed: "versturen mislukt",
};

/** Alles wat de templates over een melding nodig hebben. */
function alertView(alert: AlertWithDomain) {
  const delivery = [
    alert.slack_status !== "off" ? `Slack ${DELIVERY_LABELS[alert.slack_status]}` : null,
    alert.mail_status !== "off" ? `Mail ${DELIVERY_LABELS[alert.mail_status]}` : null,
  ].filter(Boolean);
  return {
    ...alert,
    tone: ALERT_TONE[alert.kind],
    when: formatWhen(alert.created_at),
    unread: alert.read_at === null,
    delivery: delivery.join(" · "),
    deliveryFailed: alert.slack_status === "failed" || alert.mail_status === "failed",
  };
}

type IdParams = { Params: { id: string } };

function parseId(raw: string): number | null {
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

function valuesFromSite(site: Site): FormValues {
  return {
    domain: site.domain,
    form_url: site.form_url ?? "",
    enabled: site.enabled ? "on" : "",
    schedule_type: site.schedule_type,
    fixed_time: site.fixed_time ?? "",
    window_start: site.window_start,
    window_end: site.window_end,
    frequency: site.frequency,
  };
}

/** Formulierprobleem dat op het dashboard opvalt; null als er niets aan de hand is. */
const PROBLEM_STATUSES = new Set(["no_form", "unknown_form", "page_error", "error"]);

/** Alles wat de templates over een site nodig hebben. */
function siteView(site: Site) {
  const badge = checkBadge(site);
  return {
    ...site,
    formUrl: formUrlFor(site),
    formLabel: formUrlLabel(site),
    scheduleLabel: scheduleLabel(site),
    planning: site.enabled ? scheduleLabel(site) : "Uitgeschakeld",
    nextRun: site.enabled && site.frequency !== "manual" && site.next_run_at ? formatWhen(site.next_run_at) : null,
    oneOff: site.one_off_at ? formatWhen(site.one_off_at) : null,
    badge,
    formProblem: site.check_status && PROBLEM_STATUSES.has(site.check_status) ? badge : null,
    details: checkDetailsOf(site),
    lastCheck: formatWhen(site.last_check_at),
  };
}

function sortRank(site: { enabled: 0 | 1; tone: string; lastRun: unknown }): number {
  if (!site.enabled) return 4;
  if (site.tone === "bad") return 0;
  if (site.tone === "warn") return 1;
  if (!site.lastRun) return 2;
  return 3;
}

/** Alles wat de templates over een test nodig hebben. */
function runView(run: RunWithDomain) {
  return {
    ...run,
    badge: runBadge(run),
    reason: runReason(run),
    trigger: triggerLabel(run),
    when: formatWhen(run.started_at),
    started: formatDateTime(run.started_at),
    submittedLabel: submittedLabel(run),
    mailLabel: mailLabel(run),
    stepLabel: run.failed_step ? (STEP_LABELS[run.failed_step] ?? run.failed_step) : null,
    filled: filledFieldsOf(run),
  };
}

/** Wat de testpagina toont zolang een test op de mail wacht. */
export function waitingView(
  run: { submitted_at: string | null; started_at: string },
  status: MailCheckStatus | null,
  now = new Date(),
) {
  const last = status?.lastCheckAt ?? null;
  return {
    deadline: formatClock(mailDeadline(run)),
    mailCheckOff: status === null,
    lastCheck: last ? formatClock(last) : null,
    ago: last ? formatDuration(now.getTime() - last.getTime()) : null,
    error: status?.error ?? null,
  };
}

export async function buildServer(db: Db, options: ServerOptions = {}): Promise<FastifyInstance> {
  const {
    requestCheck = () => {},
    // Zonder testrunner (bijv. in tests van de interface) wordt de test alleen aangemaakt, niet uitgevoerd.
    startTest = (siteId: number) => createTestRun(db, siteId, "manual", formUrlFor(getSite(db, siteId)!)).id,
    screenshotDir,
    onSitesChanged = () => {},
    alertChannels = { slack: false, mail: false },
    mailStatus = () => null,
  } = options;
  const app = Fastify({ logger: false });
  await app.register(formbody);

  const eta = new Eta({ views: viewsDir, cache: true });

  /** Rendert een pagina. Elke pagina krijgt de nieuwste meldingen mee voor de linkerbalk. */
  function render(reply: FastifyReply, template: string, data: object, status = 200) {
    const sidebar = {
      alerts: listAlerts(db, { limit: 6, days: 30 }).map(alertView),
      unread: countUnread(db),
      channels: alertChannels,
      refreshedAt: formatClock(new Date()),
      version: VERSION,
      mail: mailCheckSummary(mailStatus(), listWaitingForMail(db).length),
    };
    return reply.code(status).type("text/html; charset=utf-8").send(eta.render(template, { sidebar, ...data }));
  }

  function renderForm(
    reply: FastifyReply,
    options: { site?: Site; values: FormValues; errors?: FieldErrors },
    status = 200,
  ) {
    const { site, values, errors = {} } = options;
    return render(
      reply,
      "./site-form",
      {
        title: site ? `${site.domain} wijzigen` : "Site toevoegen",
        site,
        values,
        errors,
        action: site ? `/sites/${site.id}` : "/sites",
        back: site ? `/sites/${site.id}` : "/",
      },
      status,
    );
  }

  function notFound(reply: FastifyReply) {
    return render(reply, "./not-found", { title: "Niet gevonden" }, 404);
  }

  function findSite(rawId: string): Site | undefined {
    const id = parseId(rawId);
    return id === null ? undefined : getSite(db, id);
  }

  app.get("/style.css", (_request, reply) => reply.type("text/css; charset=utf-8").send(stylesheet));

  // Screenshots van de formuliercontrole
  app.get<{ Params: { file: string } }>("/screenshots/:file", async (request, reply) => {
    const { file } = request.params;
    if (!screenshotDir || !/^[\w-]+\.jpg$/.test(file)) return notFound(reply);
    try {
      const image = await readFile(path.join(screenshotDir, file));
      return reply.type("image/jpeg").send(image);
    } catch {
      return notFound(reply);
    }
  });

  // Dashboard
  app.get<{ Querystring: { melding?: string; site?: string } }>("/", (request, reply) => {
    const latest = latestRunPerSite(db);
    const daily = dailyRunsPerSite(db, 30);
    const days = lastDays(30);
    const sites = listSites(db)
      .map((site) => {
        const run = latest.get(site.id);
        const view = siteView(site);
        const cells = dayCells(days, daily.get(site.id));
        // Kleur van de rij: laatste test, of een formulierprobleem, of grijs (niet getest / uitgeschakeld).
        const tone = !site.enabled ? "off" : run ? runTone(run) : view.formProblem ? view.formProblem.tone : "off";
        return {
          ...view,
          tone,
          days: cells,
          daySummary: daySummary(cells),
          lastRun: run ? { ...run, badge: runBadge(run), when: formatWhen(run.started_at), reason: runReason(run) } : null,
        };
      })
      // Problemen bovenaan, dan niet getest, dan in orde, uitgeschakeld onderaan.
      .sort((a, b) => sortRank(a) - sortRank(b) || a.domain.localeCompare(b.domain));

    const active = sites.filter((s) => s.enabled);
    const stats = {
      active: active.length,
      ok: active.filter((s) => s.lastRun && s.lastRun.badge.tone === "ok").length,
      bad: active.filter((s) => s.lastRun && (s.lastRun.badge.tone === "bad" || s.lastRun.badge.tone === "warn")).length,
      untested: active.filter((s) => !s.lastRun).length,
    };

    let notice: string | null = null;
    const noticeFor = NOTICES[request.query.melding ?? ""];
    const noticeSite = sites.find((s) => String(s.id) === request.query.site);
    if (noticeFor && noticeSite) notice = noticeFor(noticeSite.domain);
    if (request.query.melding === "deleted") notice = "De site en zijn testresultaten zijn verwijderd.";

    const busy = sites.some((s) => s.check_status === "running" || s.lastRun?.status === "running");
    return render(reply, "./dashboard", { title: "Overzicht", sites, stats, notice, refresh: busy ? 3 : sites.some((s) => s.lastRun?.status === "waiting_for_mail") ? 30 : null });
  });

  // Site toevoegen
  app.get("/sites/new", (_request, reply) => renderForm(reply, { values: DEFAULT_VALUES }));

  app.post("/sites", (request, reply) => {
    const values = formValuesFrom(request.body);
    const parsed = parseSiteForm(values);
    if (!parsed.ok) return renderForm(reply, { values, errors: parsed.errors }, 400);
    try {
      const id = createSite(db, parsed.value);
      onSitesChanged();
      requestCheck(id); // nieuwe site: direct kijken of er een formulier staat
      return reply.redirect(`/?melding=added&site=${id}`, 303);
    } catch (error) {
      if (error instanceof DuplicateDomainError) {
        return renderForm(reply, { values, errors: { domain: error.message } }, 409);
      }
      throw error;
    }
  });

  // Sitepagina met de uitkomst van de formuliercontrole
  app.get<IdParams & { Querystring: { melding?: string } }>("/sites/:id", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    const view = siteView(site);
    const noticeFor = NOTICES[request.query.melding ?? ""];
    const allRuns = listTestRuns(db, { siteId: site.id });
    const runs = allRuns.slice(0, 10).map(runView); // de rest staat in de historie
    const running = runs.some((run) => run.status === "running");
    const days = dayCells(lastDays(30), dailyRunsPerSite(db, 30).get(site.id));
    return render(reply, "./site", {
      title: site.domain,
      site: view,
      runs,
      runCount: allRuns.length,
      days,
      daySummary: daySummary(days),
      roleLabels: ROLE_LABELS,
      notice: noticeFor ? noticeFor(site.domain) : null,
      refresh:
        site.check_status === "running" || running ? 3 : runs.some((r) => r.status === "waiting_for_mail") ? 30 : null,
    });
  });

  // Eenmalig testen: invullen en versturen. Max. 1 test per dag; een tweede test vraagt om bevestiging.
  app.post<IdParams>("/sites/:id/test", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);

    const running = runningTestRun(db, site.id);
    if (running) return reply.redirect(`/tests/${running.id}`, 303);

    const confirmed = (request.body as Record<string, unknown> | undefined)?.confirm === "1";
    const today = testRunToday(db, site.id);
    if (today && !confirmed) {
      return render(reply, "./site-test-confirm", {
        title: `${site.domain} opnieuw testen`,
        site,
        previous: { ...today, time: new Date(today.started_at).toLocaleTimeString("nl-NL", { timeStyle: "short" }) },
      });
    }
    const runId = startTest(site.id);
    return reply.redirect(`/tests/${runId}`, 303);
  });

  // Eén test in detail
  app.get<IdParams>("/tests/:id", (request, reply) => {
    const id = parseId(request.params.id);
    const run = id === null ? undefined : getTestRunWithDomain(db, id);
    if (!run) return notFound(reply);
    return render(reply, "./test", {
      title: `Test ${run.test_code}`,
      nav: "history",
      run: runView(run),
      waiting: run.status === "waiting_for_mail" ? waitingView(run, mailStatus()) : null,
      refresh: run.status === "running" ? 3 : run.status === "waiting_for_mail" ? 30 : null,
    });
  });

  // Historie van alle sites
  app.get<{ Querystring: { site?: string } }>("/historie", (request, reply) => {
    const siteId = parseId(request.query.site ?? "");
    const site = siteId === null ? undefined : getSite(db, siteId);
    const runs = listTestRuns(db, site ? { siteId: site.id } : {}).map(runView);
    return render(reply, "./history", {
      title: site ? `Historie ${site.domain}` : "Historie",
      nav: "history",
      site,
      runs,
      refresh: runs.some((run) => run.status === "running")
        ? 3
        : runs.some((run) => run.status === "waiting_for_mail")
          ? 30
          : null,
    });
  });

  app.post<IdParams>("/sites/:id/check", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    requestCheck(site.id);
    return reply.redirect(`/sites/${site.id}?melding=check`, 303);
  });

  // Planning: alleen "hoe vaak" en "wanneer"
  app.get<IdParams>("/sites/:id/planning", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    return render(reply, "./planning", { title: `Planning ${site.domain}`, site, values: valuesFromSite(site), errors: {} });
  });

  app.post<IdParams>("/sites/:id/planning", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    const posted = formValuesFrom(request.body);
    const values = { ...valuesFromSite(site) };
    for (const field of PLANNING_FIELDS) values[field] = posted[field];
    const parsed = parseSiteForm(values);
    if (!parsed.ok) {
      return render(reply, "./planning", { title: `Planning ${site.domain}`, site, values, errors: parsed.errors }, 400);
    }
    updateSite(db, site.id, parsed.value);
    onSitesChanged();
    return reply.redirect(`/sites/${site.id}?melding=planning`, 303);
  });

  // Eén losse test inplannen op een gekozen dag en tijd
  app.get<IdParams>("/sites/:id/inplannen", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    const proposal = site.one_off_at ? new Date(site.one_off_at) : new Date();
    if (!site.one_off_at) {
      proposal.setDate(proposal.getDate() + 1);
      proposal.setHours(10, 0, 0, 0);
    }
    return render(reply, "./schedule-once", {
      title: `Test inplannen ${site.domain}`,
      site,
      date: proposal.toLocaleDateString("sv-SE"),
      time: proposal.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" }),
      error: null,
      warning: null,
    });
  });

  app.post<IdParams>("/sites/:id/inplannen", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    const body = (request.body ?? {}) as Record<string, string | undefined>;
    const date = (body.date ?? "").trim();
    const time = (body.time ?? "").trim();
    const page = (error: string | null, warning: string | null, status = 400) =>
      render(reply, "./schedule-once", { title: `Test inplannen ${site.domain}`, site, date, time, error, warning }, status);

    const at = parseLocalDateTime(date, time);
    const now = new Date();
    if (!at) return page("Vul een geldige datum en tijd in.", null);
    if (at.getTime() <= now.getTime() + 60_000) return page("Kies een moment in de toekomst.", null);
    const limit = new Date(now);
    limit.setDate(limit.getDate() + 90);
    if (at > limit) return page("Kies een moment binnen 90 dagen.", null);

    // Max. 1 test per dag: op een dag waarop al getest is, eerst om bevestiging vragen.
    const sameDay = testRunToday(db, site.id, at);
    if (sameDay && body.confirm !== "1") {
      const when = new Date(sameDay.started_at).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
      return page(null, `Op die dag is dit formulier al getest (om ${when}). Toch nog een test inplannen?`, 200);
    }

    setOneOffAt(db, site.id, at);
    onSitesChanged();
    return reply.redirect(`/sites/${site.id}?melding=oneoff`, 303);
  });

  app.post<IdParams>("/sites/:id/inplannen/annuleren", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    setOneOffAt(db, site.id, null);
    onSitesChanged();
    return reply.redirect(`/sites/${site.id}?melding=oneoff_cancelled`, 303);
  });

  // Site wijzigen
  app.get<IdParams>("/sites/:id/edit", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    return renderForm(reply, { site, values: valuesFromSite(site) });
  });

  app.post<IdParams>("/sites/:id", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);

    const values = formValuesFrom(request.body);
    const parsed = parseSiteForm(values);
    if (!parsed.ok) return renderForm(reply, { site, values, errors: parsed.errors }, 400);
    try {
      updateSite(db, site.id, parsed.value);
      onSitesChanged();
      const urlChanged =
        formUrlFor(site) !== formUrlFor({ domain: parsed.value.domain, form_url: parsed.value.formUrl });
      if (urlChanged) requestCheck(site.id);
      return reply.redirect(`/sites/${site.id}?melding=${urlChanged ? "updated_check" : "updated"}`, 303);
    } catch (error) {
      if (error instanceof DuplicateDomainError) {
        return renderForm(reply, { site, values, errors: { domain: error.message } }, 409);
      }
      throw error;
    }
  });

  // Site aan/uit zetten
  app.post<IdParams>("/sites/:id/toggle", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    const enable = !site.enabled;
    setSiteEnabled(db, site.id, enable);
    onSitesChanged();
    return reply.redirect(`/sites/${site.id}?melding=${enable ? "enabled" : "disabled"}`, 303);
  });

  // Site verwijderen: eerst een bevestigingspagina, pas na "Ja, verwijderen" echt weg.
  app.get<IdParams>("/sites/:id/delete", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    return render(reply, "./site-delete", {
      title: `${site.domain} verwijderen`,
      site,
      testRunCount: countTestRuns(db, site.id),
    });
  });

  app.post<IdParams>("/sites/:id/delete", (request, reply) => {
    const site = findSite(request.params.id);
    if (!site) return notFound(reply);
    const screenshots = screenshotsOfSite(db, site.id);
    deleteSite(db, site.id); // testresultaten gaan mee (ON DELETE CASCADE)
    if (screenshotDir) {
      for (const file of screenshots) rmSync(path.join(screenshotDir, file), { force: true });
    }
    return reply.redirect("/?melding=deleted", 303);
  });

  // Meldingen
  app.get("/meldingen", (_request, reply) => {
    return render(reply, "./alerts", {
      title: "Meldingen",
      nav: "alerts",
      alerts: listAlerts(db, { days: 30 }).map(alertView),
    });
  });

  /** Melding openen = gelezen; door naar de test (of de site als de test er niet meer is). */
  app.get<IdParams>("/meldingen/:id", (request, reply) => {
    const id = parseId(request.params.id);
    const alert = id === null ? undefined : getAlert(db, id);
    if (!alert) return notFound(reply);
    markRead(db, alert.id);
    return reply.redirect(alert.run_id ? `/tests/${alert.run_id}` : `/sites/${alert.site_id}`, 303);
  });

  app.post("/meldingen/gelezen", (request, reply) => {
    markAllRead(db);
    // Terug naar de pagina waar je was (alleen eigen pagina's).
    const referer = request.headers.referer;
    let back = "/meldingen";
    if (referer) {
      try {
        const url = new URL(referer);
        if (url.host === request.headers.host) back = url.pathname + url.search;
      } catch {
        // ongeldige referer: naar de meldingenpagina
      }
    }
    return reply.redirect(back, 303);
  });

  app.setNotFoundHandler((_request, reply) => notFound(reply));

  return app;
}
