import type { FastifyInstance } from "fastify";
import { beforeEach, describe, expect, it } from "vitest";
import { type Db, openDatabase } from "../src/db/database.ts";
import { getSite, listSites } from "../src/sites/repository.ts";
import { buildServer } from "../src/web/server.ts";

let db: Db;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDatabase(":memory:");
  app = await buildServer(db);
});

const post = (url: string, fields: Record<string, string>) =>
  app.inject({
    method: "POST",
    url,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    payload: new URLSearchParams(fields).toString(),
  });

const minimal = {
  domain: "voorbeeld.nl",
  schedule_type: "window",
  window_start: "09:00",
  window_end: "17:00",
  frequency: "weekdays",
  enabled: "on",
};

describe("webinterface", () => {
  it("toont een leeg dashboard", async () => {
    const response = await app.inject("/");
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("Nog geen sites");
  });

  it("voegt een site toe en toont hem op het dashboard", async () => {
    const response = await post("/sites", { ...minimal, domain: "https://www.Voorbeeld.nl/" });
    expect(response.statusCode).toBe(303);
    expect(listSites(db).map((s) => s.domain)).toEqual(["www.voorbeeld.nl"]);

    const dashboard = await app.inject(response.headers.location as string);
    expect(dashboard.body).toContain("www.voorbeeld.nl is toegevoegd.");
    expect(dashboard.body).toContain("/contact/");
    expect(dashboard.body).toContain("Werkdagen, willekeurig 09:00–17:00");
  });

  it("toont fouten in het formulier en slaat niets op", async () => {
    const response = await post("/sites", { ...minimal, domain: "geen domein" });
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain("geen geldige domeinnaam");
    expect(response.body).toContain('value="geen domein"'); // invoer blijft staan
    expect(listSites(db)).toHaveLength(0);
  });

  it("weigert een domein dat er al in staat", async () => {
    await post("/sites", minimal);
    const response = await post("/sites", minimal);
    expect(response.statusCode).toBe(409);
    expect(response.body).toContain("staat er al in");
  });

  it("wijzigt een site", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    const response = await post(`/sites/${site!.id}`, {
      ...minimal,
      form_url: "/offerte/",
      schedule_type: "fixed",
      fixed_time: "08:30",
      frequency: "daily",
    });
    expect(response.statusCode).toBe(303);
    expect(getSite(db, site!.id)).toMatchObject({
      form_url: "https://voorbeeld.nl/offerte/",
      schedule_type: "fixed",
      fixed_time: "08:30",
      frequency: "daily",
    });
  });

  it("schakelt een site uit en weer in", async () => {
    await post("/sites", minimal);
    const [site] = listSites(db);
    await post(`/sites/${site!.id}/toggle`, {});
    expect(getSite(db, site!.id)?.enabled).toBe(0);
    await post(`/sites/${site!.id}/toggle`, {});
    expect(getSite(db, site!.id)?.enabled).toBe(1);
  });

  it("escapet HTML in invoer", async () => {
    const response = await post("/sites", { ...minimal, domain: "<script>alert(1)</script>" });
    expect(response.body).not.toContain("<script>alert(1)</script>");
  });

  it("geeft 404 voor een onbekende site", async () => {
    expect((await app.inject("/sites/999/edit")).statusCode).toBe(404);
    expect((await app.inject("/sites/abc/edit")).statusCode).toBe(404);
  });
});
