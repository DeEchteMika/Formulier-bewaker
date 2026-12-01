// Bepaalt op basis van de pagina-analyse welk formulier er staat en wat de tool ermee kan.

import type { Page } from "playwright";
import { analyzePage, type RawAnalysis, type RawGravityForm } from "./analyze-page.ts";

export type FormType = "gravity_forms" | "unknown_form" | "no_form";

/** Gravity Forms-veldtypes die de tool in stap 6 kan invullen. */
export const FILLABLE_TYPES = new Set([
  "text",
  "name",
  "email",
  "phone",
  "textarea",
  "select",
  "radio",
  "checkbox",
  "consent",
  "website",
  "number",
]);

export interface DetectedField {
  id: string;
  label: string;
  type: string;
  required: boolean;
  fillable: boolean;
}

export interface Detection {
  type: FormType;
  message: string;
  formId: number | null;
  formTitle: string | null;
  fields: DetectedField[];
  spamProtection: string[];
  warnings: string[];
  plugin: string | null;
}

/** Kiest bij meerdere Gravity Forms het contactformulier: eerst met tekstvak, dan met de meeste velden. */
function pickForm(forms: RawGravityForm[]): RawGravityForm {
  return [...forms].sort(
    (a, b) => Number(b.hasTextarea) - Number(a.hasTextarea) || b.fields.length - a.fields.length,
  )[0]!;
}

function fieldName(field: DetectedField): string {
  return field.label || field.id;
}

/** Zet de ruwe analyse om naar een uitkomst met een leesbare melding. Los van de browser, zodat het te testen is. */
export function interpretAnalysis(raw: RawAnalysis, url: string): Detection {
  const spamProtection = [...raw.spamProtection];

  if (raw.gravityForms.length > 0) {
    const form = pickForm(raw.gravityForms);
    const fields: DetectedField[] = form.fields.map((f) => ({ ...f, fillable: FILLABLE_TYPES.has(f.type) }));
    const warnings: string[] = [];

    if (form.hasHoneypot) spamProtection.push("Honeypot (geen probleem: de tool laat verborgen velden leeg)");
    if (fields.some((f) => f.type === "captcha") && !spamProtection.some((s) => s.startsWith("reCAPTCHA"))) {
      spamProtection.push("reCAPTCHA");
    }

    for (const field of fields) {
      if (field.type === "captcha") continue; // staat al bij spambeveiliging
      if (field.required && !field.fillable) {
        warnings.push(`Verplicht veld "${fieldName(field)}" (type ${field.type}) kan de tool niet invullen.`);
      }
    }
    if (spamProtection.some((s) => /reCAPTCHA|hCaptcha|Turnstile/.test(s))) {
      warnings.push("Er staat een captcha op de pagina. Die kan de testinzending blokkeren (afstemmen met begeleider).");
    }
    if (form.pageCount > 1) warnings.push(`Formulier met ${form.pageCount} pagina's; dat wordt nog niet ondersteund.`);
    if (!form.hasSubmitButton) warnings.push("Geen verzendknop gevonden.");
    if (raw.gravityForms.length > 1) {
      warnings.push(
        `Er staan ${raw.gravityForms.length} Gravity Forms-formulieren op de pagina; gekozen: formulier ${form.formId}.`,
      );
    }

    const inputFields = fields.filter((f) => f.type !== "captcha");
    const names = inputFields.map(fieldName).join(", ");
    return {
      type: "gravity_forms",
      message: `Gravity Forms-formulier gevonden (formulier ${form.formId}, ${inputFields.length} velden: ${names}).`,
      formId: form.formId,
      formTitle: form.title || null,
      fields,
      spamProtection,
      warnings,
      plugin: "Gravity Forms",
    };
  }

  const other = raw.otherForms[0];
  if (other || raw.embeddedForm) {
    const plugin = other?.plugin ?? raw.embeddedForm;
    const kind = other ? "een formulier" : `een extern formulier (${raw.embeddedForm})`;
    const lijktOp = other && other.plugin ? ` (lijkt op ${other.plugin})` : "";
    return {
      type: "unknown_form",
      message:
        `Er staat ${kind}${lijktOp}, maar het is geen Gravity Forms. ` +
        "De tool vult alleen Gravity Forms in; er is niets ingevuld.",
      formId: null,
      formTitle: null,
      fields: [],
      spamProtection,
      warnings: [],
      plugin,
    };
  }

  return {
    type: "no_form",
    message: `Geen formulier gevonden op ${url}. Staat het ergens anders? Stel dan een afwijkende formulier-URL in.`,
    formId: null,
    formTitle: null,
    fields: [],
    spamProtection,
    warnings: [],
    plugin: null,
  };
}

/** Analyseert de pagina die op dit moment in de browser open staat. */
export async function detectForm(page: Page, url: string): Promise<Detection> {
  const raw = await page.evaluate(analyzePage);
  return interpretAnalysis(raw, url);
}
