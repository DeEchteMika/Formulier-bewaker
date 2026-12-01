import { describe, expect, it } from "vitest";
import { ConfigError, parseConfig } from "../src/config.ts";

describe("parseConfig", () => {
  it("gebruikt standaardwaarden als niets is ingevuld", () => {
    const config = parseConfig({});
    expect(config.PORT).toBe(3000);
    expect(config.DATA_DIR).toBe("./data");
    expect(config.SLACK_WEBHOOK_URL).toBeUndefined();
  });

  it("ziet lege regels als niet ingevuld", () => {
    const config = parseConfig({ SLACK_WEBHOOK_URL: "", PORT: "" });
    expect(config.SLACK_WEBHOOK_URL).toBeUndefined();
    expect(config.PORT).toBe(3000);
  });

  it("zet getallen om", () => {
    expect(parseConfig({ PORT: "8080" }).PORT).toBe(8080);
  });

  it("geeft een leesbare fout bij een ongeldige waarde", () => {
    expect(() => parseConfig({ TEST_EMAIL: "geen-mailadres" })).toThrow(ConfigError);
    expect(() => parseConfig({ TEST_EMAIL: "geen-mailadres" })).toThrow(/TEST_EMAIL/);
  });
});
