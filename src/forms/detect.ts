// Bepaalt op basis van de pagina-analyse welk formulier er staat en wat de tool ermee kan.

import type { Page } from "playwright";
import { analyzePage, type RawAnalysis, type RawForm, type RawInput } from "./analyze-page.ts";
import { type Role, roleOf } from "./fields.ts";

/**
 * gravity_forms: Gravity Forms gevonden.
 * other_form:    ander formulier waarvan de tool alle verplichte velden herkent.
 * unknown_form:  formulier dat de tool niet (volledig) herkent; er wordt niets ingevuld.
 * no_form:       geen contactformulier op de pagina.
 */
export type FormType = "gravity_forms" | "other_form" | "unknown_form" | "no_form";

export interface DetectedField {
  key: string; // data-pdk-input
  label: string;
  type: string;
  required: boolean;
  role: Role;
  fillable: boolean;
  options: RawInput["options"];
}

export interface Detection {
  type: FormType;
  message: string;
  formIndex: number | null; // data-pdk-form van het gekozen formulier
  formId: number | null; // Gravity Forms-formulier-id
  formTitle: string | null;
  fields: DetectedField[];
  spamProtection: string[];
  warnings: string[];
  plugin: string | null;
}

/** Captcha's die een bezoeker zelf moet oplossen. De tool omzeilt die niet. */
export function hasVisibleCaptcha(spamProtection: string[]): boolean {
  return spamProtection.some((s) => s === "reCAPTCHA" || s === "hCaptcha" || s === "Cloudflare Turnstile");
}

/** Kiest het contactformulier: Gravity Forms eerst, dan met tekstvak, dan met de meeste velden. */
function pickForm(forms: RawForm[]): RawForm | undefined {
  return [...forms].sort(
    (a, b) =>
      Number(b.gfFormId !== null) - Number(a.gfFormId !== null) ||
      Number(b.hasTextarea) - Number(a.hasTextarea) ||
      b.inputs.length - a.inputs.length,
  )[0];
}

const fieldName = (field: DetectedField) => field.label || field.type;

/** Zet de ruwe analyse om naar een uitkomst met een leesbare melding. Los van de browser, zodat het te testen is. */
export function interpretAnalysis(raw: RawAnalysis, url: string): Detection {
  const spamProtection = [...raw.spamProtection];
  const form = pickForm(raw.forms);

  if (!form) {
    if (raw.embeddedForm) {
      return {
        ...empty(spamProtection),
        type: "unknown_form",
        plugin: raw.embeddedForm,
        message: `Er staat een extern formulier (${raw.embeddedForm}). Dat kan de tool niet invullen; er is niets ingevuld.`,
      };
    }
    return {
      ...empty(spamProtection),
      type: "no_form",
      message: `Geen formulier gevonden op ${url}. Staat het ergens anders? Stel dan een afwijkende formulier-URL in.`,
    };
  }

  const fields: DetectedField[] = form.inputs.map((input) => {
    const role = roleOf(input);
    return {
      key: input.key,
      label: input.label,
      type: input.gfType ?? input.type,
      required: input.required,
      role,
      fillable: role !== "unknown",
      options: input.options,
    };
  });

  if (form.honeypot) spamProtection.push("Honeypot (geen probleem: de tool laat verborgen velden leeg)");
  if (form.hasCaptchaField && !spamProtection.some((s) => s.startsWith("reCAPTCHA"))) spamProtection.push("reCAPTCHA");

  const isGravity = form.gfFormId !== null;
  const unfillable = fields.filter((f) => f.required && !f.fillable);
  const warnings: string[] = [];

  if (isGravity) {
    for (const field of unfillable) {
      warnings.push(`Verplicht veld "${fieldName(field)}" (type ${field.type}) kan de tool niet invullen.`);
    }
  }
  if (hasVisibleCaptcha(spamProtection)) {
    warnings.push("Er staat een captcha op de pagina. Die kan de testinzending blokkeren (afstemmen met begeleider).");
  }
  if (form.pageCount > 1) warnings.push(`Formulier met ${form.pageCount} pagina's; dat wordt nog niet ondersteund.`);
  if (!form.hasSubmitButton) warnings.push("Geen verzendknop gevonden.");
  if (!fields.some((f) => ["message", "subject", "name", "last_name"].includes(f.role))) {
    warnings.push("Geen veld gevonden om de testcode in te zetten (bericht, onderwerp of naam).");
  }
  const gfCount = raw.forms.filter((f) => f.gfFormId !== null).length;
  if (isGravity && gfCount > 1) {
    warnings.push(`Er staan ${gfCount} Gravity Forms-formulieren op de pagina; gekozen: formulier ${form.gfFormId}.`);
  }

  const names = fields.map(fieldName).join(", ");
  const base = {
    formIndex: form.index,
    formId: form.gfFormId,
    formTitle: form.title || null,
    fields,
    spamProtection,
    warnings,
    plugin: form.plugin,
  };

  if (isGravity) {
    return {
      ...base,
      type: "gravity_forms",
      message: `Gravity Forms-formulier gevonden (formulier ${form.gfFormId}, ${fields.length} velden: ${names}).`,
    };
  }

  const kind = form.plugin ?? "eigen formulier";
  if (unfillable.length > 0) {
    const list = unfillable.map((f) => `"${fieldName(f)}"`).join(", ");
    return {
      ...base,
      type: "unknown_form",
      message:
        `Er staat een formulier (${kind}), maar de tool herkent niet alle verplichte velden: ${list}. ` +
        "Er wordt niets ingevuld.",
    };
  }
  return {
    ...base,
    type: "other_form",
    message: `Formulier herkend (${kind}, ${fields.length} velden: ${names}). Alle verplichte velden kan de tool invullen.`,
  };
}

function empty(spamProtection: string[]): Omit<Detection, "type" | "message"> {
  return {
    formIndex: null,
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
