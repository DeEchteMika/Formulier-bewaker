// De webinterface: dashboard en sites toevoegen, wijzigen en aan/uit zetten.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import formbody from "@fastify/formbody";
import { Eta } from "eta";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import type { Db } from "../db/database.ts";
import { createSite, DuplicateDomainError, getSite, listSites, setSiteEnabled, updateSite } from "../sites/repository.ts";
import { formUrlFor, formUrlLabel, scheduleLabel, type Site } from "../sites/site.ts";
import {
  DEFAULT_VALUES,
  type FieldErrors,
  formValuesFrom,
  type FormValues,
  parseSiteForm,
} from "../sites/validation.ts";

const viewsDir = fileURLToPath(new URL("./views", import.meta.url));
const stylesheet = readFileSync(new URL("./public/style.css", import.meta.url), "utf8");

/** Meldingen bovenaan het dashboard na een actie (via ?melding=...). */
const NOTICES: Record<string, (domain: string) => string> = {
  added: (d) => `${d} is toegevoegd.`,
  updated: (d) => `${d} is gewijzigd.`,
  enabled: (d) => `${d} is ingeschakeld.`,
  disabled: (d) => `${d} is uitgeschakeld. De historie blijft bewaard.`,
};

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

export async function buildServer(db: Db): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(formbody);

  const eta = new Eta({ views: viewsDir, cache: true });

  function render(reply: FastifyReply, template: string, data: object, status = 200) {
    return reply.code(status).type("text/html; charset=utf-8").send(eta.render(template, data));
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
      },
      status,
    );
  }

  function notFound(reply: FastifyReply) {
    return render(reply, "./not-found", { title: "Niet gevonden" }, 404);
  }

  app.get("/style.css", (_request, reply) => reply.type("text/css; charset=utf-8").send(stylesheet));

  // Dashboard
  app.get<{ Querystring: { melding?: string; site?: string } }>("/", (request, reply) => {
    const sites = listSites(db).map((site) => ({
      ...site,
      formUrl: formUrlFor(site),
      formLabel: formUrlLabel(site),
      scheduleLabel: scheduleLabel(site),
    }));

    let notice: string | null = null;
    const noticeFor = NOTICES[request.query.melding ?? ""];
    const noticeSite = sites.find((s) => String(s.id) === request.query.site);
    if (noticeFor && noticeSite) notice = noticeFor(noticeSite.domain);

    return render(reply, "./dashboard", { title: "Sites", sites, notice });
  });

  // Site toevoegen
  app.get("/sites/new", (_request, reply) => renderForm(reply, { values: DEFAULT_VALUES }));

  app.post("/sites", (request, reply) => {
    const values = formValuesFrom(request.body);
    const parsed = parseSiteForm(values);
    if (!parsed.ok) return renderForm(reply, { values, errors: parsed.errors }, 400);
    try {
      const id = createSite(db, parsed.value);
      return reply.redirect(`/?melding=added&site=${id}`, 303);
    } catch (error) {
      if (error instanceof DuplicateDomainError) {
        return renderForm(reply, { values, errors: { domain: error.message } }, 409);
      }
      throw error;
    }
  });

  // Site wijzigen
  app.get<IdParams>("/sites/:id/edit", (request, reply) => {
    const id = parseId(request.params.id);
    const site = id === null ? undefined : getSite(db, id);
    if (!site) return notFound(reply);
    return renderForm(reply, { site, values: valuesFromSite(site) });
  });

  app.post<IdParams>("/sites/:id", (request, reply) => {
    const id = parseId(request.params.id);
    const site = id === null ? undefined : getSite(db, id);
    if (!site) return notFound(reply);

    const values = formValuesFrom(request.body);
    const parsed = parseSiteForm(values);
    if (!parsed.ok) return renderForm(reply, { site, values, errors: parsed.errors }, 400);
    try {
      updateSite(db, site.id, parsed.value);
      return reply.redirect(`/?melding=updated&site=${site.id}`, 303);
    } catch (error) {
      if (error instanceof DuplicateDomainError) {
        return renderForm(reply, { site, values, errors: { domain: error.message } }, 409);
      }
      throw error;
    }
  });

  // Site aan/uit zetten
  app.post<IdParams>("/sites/:id/toggle", (request, reply) => {
    const id = parseId(request.params.id);
    const site = id === null ? undefined : getSite(db, id);
    if (!site) return notFound(reply);
    const enable = !site.enabled;
    setSiteEnabled(db, site.id, enable);
    return reply.redirect(`/?melding=${enable ? "enabled" : "disabled"}&site=${site.id}`, 303);
  });

  app.setNotFoundHandler((_request, reply) => notFound(reply));

  return app;
}
