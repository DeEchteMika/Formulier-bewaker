// Welke rol heeft een veld (naam, e-mail, bericht, ...) en wat vult de tool erin?
// Alleen velden met een herkende rol worden ingevuld; de tool gokt niet.

import type { RawInput } from "./analyze-page.ts";

export type Role =
  | "email"
  | "phone"
  | "first_name"
  | "last_name"
  | "name"
  | "company"
  | "subject"
  | "message"
  | "consent"
  | "website"
  | "choice"
  | "number"
  | "unknown";

export const ROLE_LABELS: Record<Role, string> = {
  email: "E-mail",
  phone: "Telefoon",
  first_name: "Voornaam",
  last_name: "Achternaam",
  name: "Naam",
  company: "Bedrijf",
  subject: "Onderwerp",
  message: "Bericht",
  consent: "Toestemming (aanvinken)",
  website: "Website",
  choice: "Keuze (eerste optie)",
  number: "Getal",
  unknown: "Onbekend",
};

type FieldInfo = Pick<RawInput, "tag" | "type" | "name" | "label" | "autocomplete" | "options" | "gfType">;

/** Bepaalt de rol van een veld aan de hand van type, autocomplete, label en naam. */
export function roleOf(field: FieldInfo): Role {
  const label = field.label.toLowerCase();
  const ac = field.autocomplete.toLowerCase();
  const text = `${label} ${field.name.toLowerCase()}`;

  if (field.type === "file") return "unknown";
  if (field.type === "checkbox") {
    const all = `${text} ${field.options.map((o) => o.label).join(" ")}`.toLowerCase();
    if (field.gfType === "consent" || /akkoord|privacy|toestemming|voorwaarden|accepte|agree|consent|gdpr|avg/.test(all)) {
      return "consent";
    }
    return "choice";
  }
  if (field.type === "radio" || field.tag === "select") return "choice";

  if (field.type === "email" || /\bemail\b/.test(ac) || /e-?mail/.test(text)) return "email";
  if (field.type === "tel" || ac.startsWith("tel") || /telefoon|telephone|phone|mobiel|gsm|\btel\b/.test(text)) {
    return "phone";
  }
  if (ac === "given-name" || /voornaam|first.?name/.test(text)) return "first_name";
  if (ac === "family-name" || /achternaam|last.?name|surname/.test(text)) return "last_name";
  if (ac === "organization" || /bedrijf|organisatie|company|firma/.test(text)) return "company";
  if (ac === "name" || /\bnaam\b|\bname\b/.test(text)) return "name";
  if (/onderwerp|subject/.test(text)) return "subject";
  if (field.tag === "textarea" || /bericht|vraag|opmerking|toelichting|omschrijving|message|comment/.test(text)) {
    return "message";
  }
  if (field.type === "url" || ac === "url" || /website|\burl\b/.test(text)) return "website";
  if (field.type === "number") return "number";
  return "unknown";
}

/** Rollen die de tool ook invult als het veld niet verplicht is. Overige optionele velden blijven leeg. */
const FILL_WHEN_OPTIONAL = new Set<Role>(["email", "phone", "first_name", "last_name", "name", "company", "subject", "message"]);

export function shouldFill(role: Role, required: boolean): boolean {
  if (role === "unknown") return false;
  return required || FILL_WHEN_OPTIONAL.has(role);
}

export interface TestData {
  testCode: string;
  email: string;
}

/** Vaste testgegevens: herkenbaar als test, geen echte persoonsgegevens. */
export function valueFor(role: Role, data: TestData, codeInName: boolean): string {
  switch (role) {
    case "name":
      return codeInName ? `PDK Formtest ${data.testCode}` : "PDK Formtest";
    case "first_name":
      return "PDK";
    case "last_name":
      return codeInName ? `Formtest ${data.testCode}` : "Formtest";
    case "email":
      return data.email;
    case "phone":
      return "0000000000";
    case "company":
      return "PDK Formtest";
    case "subject":
      return data.testCode;
    case "message":
      return `${data.testCode} — automatische test, niet beantwoorden`;
    case "website":
      return "https://example.com";
    case "number":
      return "1";
    default:
      return "";
  }
}
