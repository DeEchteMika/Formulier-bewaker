// Instellingen uit .env inlezen en controleren.
// Geheimen (wachtwoorden, webhooks) staan alleen in .env, nooit in de code.

import { existsSync } from "node:fs";
import { z } from "zod";

z.config(z.locales.nl()); // foutmeldingen in het Nederlands

// Een lege regel in .env (bijv. "SLACK_WEBHOOK_URL=") telt als "niet ingevuld".
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(emptyToUndefined, schema.optional());

const configSchema = z.object({
  // Webinterface
  PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(3000)),
  DATA_DIR: z.preprocess(emptyToUndefined, z.string().default("./data")),

  // Testmailbox (IMAP): hier moet de testinzending aankomen
  MAILBOX_HOST: optional(z.string()),
  MAILBOX_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().default(993)),
  MAILBOX_USER: optional(z.string()),
  MAILBOX_PASSWORD: optional(z.string()),
  MAILBOX_FOLDER: z.preprocess(emptyToUndefined, z.string().default("INBOX")),

  // E-mailadres dat in het formulier wordt ingevuld. example.com is gereserveerd voor tests:
  // geldig van vorm, maar er komt nooit mail aan bij een echt persoon.
  TEST_EMAIL: z.preprocess(emptyToUndefined, z.email().default("pdk-formtest@example.com")),
  // Reserve-adres: als het formulier de inzending weigert (bijv. "e-mailadres ongeldig"), volgt één
  // tweede poging met dit adres. Moet een echt adres van PDK/jezelf zijn: het formulier kan er mail naartoe sturen.
  TEST_EMAIL_FALLBACK: optional(z.email()),

  // Meldingen via Slack
  SLACK_WEBHOOK_URL: optional(z.url()),

  // Meldingen via mail (SMTP)
  SMTP_HOST: optional(z.string()),
  SMTP_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().default(587)),
  SMTP_USER: optional(z.string()),
  SMTP_PASSWORD: optional(z.string()),
  ALERT_EMAIL_FROM: optional(z.email()),
  ALERT_EMAIL_TO: optional(z.email()),
});

export type Config = z.infer<typeof configSchema>;

export class ConfigError extends Error {}

/** Controleert de instellingen. Gooit een ConfigError met een leesbare uitleg als er iets niet klopt. */
export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`);
    throw new ConfigError(`De instellingen in .env kloppen niet:\n${problems.join("\n")}`);
  }
  return result.data;
}

/** Leest .env (als die bestaat) in en controleert de instellingen. */
export function loadConfig(envFile = ".env"): Config {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  return parseConfig(process.env);
}
