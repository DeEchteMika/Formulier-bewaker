// Deze functies draaien IN de browser (via page.evaluate).
// Ze mogen daarom niets van buiten gebruiken: geen imports, geen variabelen van buiten de functie.

export interface RawOption {
  key: string; // data-pdk-input van de losse optie (radio/checkbox), "" bij select
  label: string;
  value: string;
}

export interface RawInput {
  key: string; // waarde van data-pdk-input, om het veld daarna terug te vinden
  tag: string; // input, textarea, select
  type: string; // text, email, tel, textarea, select, checkbox, radio, file, ...
  name: string;
  label: string;
  autocomplete: string;
  required: boolean;
  options: RawOption[];
  gfType: string | null; // Gravity Forms-veldtype, bijv. "consent"
}

export interface RawForm {
  index: number; // waarde van data-pdk-form
  gfFormId: number | null; // null = geen Gravity Forms
  title: string;
  plugin: string | null;
  inputs: RawInput[];
  honeypot: boolean;
  hasCaptchaField: boolean;
  hasSubmitButton: boolean;
  pageCount: number;
  hasTextarea: boolean;
}

export interface RawAnalysis {
  forms: RawForm[]; // alleen formulieren die op een contactformulier lijken
  embeddedForm: string | null; // extern formulier in een iframe (Google Forms, HubSpot, ...)
  spamProtection: string[];
}

/** Beschrijft alle (contact)formulieren op de pagina en markeert ze zodat ze later in te vullen zijn. */
export function analyzePage(): RawAnalysis {
  const isVisible = (el: Element): boolean => {
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  // Honeypot: een veld dat voor bezoekers verborgen is maar voor spambots niet. Nooit invullen.
  const isHoneypot = (el: Element): boolean => {
    if (el.closest('.gform_validation_container, .gfield--type-honeypot, [aria-hidden="true"]')) return true;
    if (el.getAttribute("tabindex") === "-1" && el.tagName !== "SELECT") return true;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && (rect.right <= 0 || rect.bottom <= -window.scrollY); // buiten beeld geplaatst
  };

  const clean = (text: string | null | undefined): string =>
    (text ?? "")
      .replace(/\((vereist|verplicht|required|optioneel|optional|niet verplicht)\)/gi, "")
      .replace(/\*/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const textWithout = (node: Element | null, removeSelector: string): string => {
    if (!node) return "";
    const copy = node.cloneNode(true) as Element;
    copy.querySelectorAll(removeSelector).forEach((el) => el.remove());
    return clean(copy.textContent);
  };

  const ownLabel = (el: Element, form: Element): string => {
    const id = el.getAttribute("id");
    const forLabel = id ? form.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
    const label = forLabel ?? el.closest("label");
    if (label) {
      const text = textWithout(label, "input, select, textarea, .gfield_required");
      if (text) return text;
    }
    const aria = el.getAttribute("aria-label");
    if (aria) return clean(aria);
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map((ref) => clean(document.getElementById(ref)?.textContent))
        .join(" ")
        .trim();
      if (text) return text;
    }
    return clean(el.getAttribute("placeholder"));
  };

  const pluginOf = (form: Element): string | null => {
    if (/^gform_\d+$/.test(form.id)) return "Gravity Forms";
    if (form.closest(".wpcf7")) return "Contact Form 7";
    if (form.matches(".wpforms-form") || form.closest(".wpforms-container")) return "WPForms";
    if (form.matches(".elementor-form") || form.closest(".elementor-widget-form")) return "Elementor";
    if (form.closest(".nf-form-cont")) return "Ninja Forms";
    if (form.closest(".frm_forms")) return "Formidable Forms";
    if (form.matches(".frm-fluent-form, .fluent_form") || form.closest(".fluentform")) return "Fluent Forms";
    if (form.matches(".hs-form") || form.closest(".hbspt-form")) return "HubSpot";
    return null;
  };

  const SKIP_TYPES = ["hidden", "submit", "button", "reset", "image"];
  const forms: RawForm[] = [];

  Array.from(document.querySelectorAll("form")).forEach((form, index) => {
    form.setAttribute("data-pdk-form", String(index));
    const gfMatch = /^gform_(\d+)$/.exec(form.id);
    const gfFormId = gfMatch ? Number(gfMatch[1]) : null;

    if (gfFormId !== null && !isVisible(form)) return;
    if (gfFormId === null) {
      // Alleen formulieren die op een contactformulier lijken: een tekstvak of minstens 2 zichtbare velden.
      // Zoek-, inlog- en nieuwsbriefformulieren (1 veld) tellen niet mee.
      if (form.getAttribute("role") === "search" || form.closest('[role="search"]')) return;
      if (form.querySelector('input[type="password"]')) return;
      const visible = Array.from(
        form.querySelectorAll(
          'input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="url"], textarea, select',
        ),
      ).filter((el) => isVisible(el) && !isHoneypot(el));
      if (!visible.some((el) => el.tagName === "TEXTAREA") && visible.length < 2) return;
    }

    const inputs: RawInput[] = [];
    const groups = new Map<string, RawInput>();
    let honeypot = false;
    let hasCaptchaField = false;
    let counter = 0;

    for (const el of Array.from(form.querySelectorAll("input, textarea, select"))) {
      const tag = el.tagName.toLowerCase();
      const type = tag === "input" ? ((el as HTMLInputElement).type || "text").toLowerCase() : tag;
      if (SKIP_TYPES.includes(type)) continue;
      if (isHoneypot(el)) {
        honeypot = true;
        continue;
      }

      const gfield = el.closest(".gfield");
      if (gfield) {
        if (gfield.classList.contains("gfield--type-captcha") || gfield.querySelector(".ginput_recaptcha")) {
          hasCaptchaField = true;
          continue;
        }
        if (!isVisible(gfield)) continue; // voorwaardelijk verborgen veld
      }

      const isChoice = type === "radio" || type === "checkbox";
      const labelEl = isChoice ? el.closest("label") ?? form.querySelector(`label[for="${CSS.escape(el.id || "-")}"]`) : null;
      if (!isVisible(el) && !(isChoice && labelEl && isVisible(labelEl))) continue;

      const key = `${index}-${counter++}`;
      el.setAttribute("data-pdk-input", key);

      const typeClass = gfield ? Array.from(gfield.classList).find((c) => c.startsWith("gfield--type-")) : undefined;
      const gfType = typeClass ? typeClass.slice("gfield--type-".length) : null;
      const required =
        (el as HTMLInputElement).required ||
        el.getAttribute("aria-required") === "true" ||
        (gfield?.classList.contains("gfield_contains_required") ?? false);

      const own = ownLabel(el, form);
      const containerLabel = gfield
        ? textWithout(gfield.querySelector(".gfield_label"), ".gfield_required")
        : clean(el.closest("fieldset")?.querySelector("legend")?.textContent);

      if (isChoice) {
        const groupName = (el as HTMLInputElement).name || key;
        let group = groups.get(groupName);
        if (!group) {
          group = {
            key,
            tag,
            type,
            name: (el as HTMLInputElement).name,
            label: containerLabel || own,
            autocomplete: "",
            required: false,
            options: [],
            gfType,
          };
          groups.set(groupName, group);
          inputs.push(group);
        }
        group.options.push({ key, label: own, value: (el as HTMLInputElement).value });
        group.required = group.required || required;
        continue;
      }

      // Bij velden met meerdere invoervakken (bijv. GF-naamveld: voornaam + achternaam) beide labels gebruiken.
      let label = own || containerLabel;
      if (gfield && containerLabel && own && own !== containerLabel && gfield.querySelectorAll("input, select").length > 1) {
        label = `${containerLabel} ${own}`;
      }

      inputs.push({
        key,
        tag,
        type,
        name: (el as HTMLInputElement).name ?? "",
        label,
        autocomplete: (el.getAttribute("autocomplete") ?? "").toLowerCase(),
        required,
        options:
          tag === "select"
            ? Array.from((el as HTMLSelectElement).options).map((o) => ({ key: "", label: clean(o.text), value: o.value }))
            : [],
        gfType,
      });
    }

    const wrapper = form.closest(".gform_wrapper");
    forms.push({
      index,
      gfFormId,
      title: clean(wrapper?.querySelector(".gform_title")?.textContent),
      plugin: pluginOf(form),
      inputs,
      honeypot,
      hasCaptchaField,
      hasSubmitButton:
        form.querySelector('.gform_button, input[type="submit"], button[type="submit"], button:not([type])') !== null,
      pageCount: Math.max(1, form.querySelectorAll(".gform_page").length),
      hasTextarea: form.querySelector("textarea") !== null,
    });
  });

  // --- Extern formulier in een iframe ---
  let embeddedForm: string | null = null;
  const iframeSources = Array.from(document.querySelectorAll("iframe")).map((f) => f.src);
  const embeds: [RegExp, string][] = [
    [/docs\.google\.com\/forms/, "Google Forms"],
    [/typeform\.com/, "Typeform"],
    [/hsforms\.(com|net)|hubspot\.com/, "HubSpot"],
    [/jotform/, "Jotform"],
    [/forms\.office\.com/, "Microsoft Forms"],
  ];
  for (const [pattern, name] of embeds) {
    if (iframeSources.some((src) => pattern.test(src))) {
      embeddedForm = name;
      break;
    }
  }

  // --- Spambeveiliging op de pagina ---
  const spamProtection: string[] = [];
  const scriptSources = Array.from(document.querySelectorAll("script[src]")).map((s) => (s as HTMLScriptElement).src);
  const has = (selector: string) => document.querySelector(selector) !== null;
  if (has('.g-recaptcha, .ginput_recaptcha, iframe[src*="recaptcha"]')) spamProtection.push("reCAPTCHA");
  else if (scriptSources.some((src) => /recaptcha\/(api|enterprise)\.js\?.*render=/.test(src)))
    spamProtection.push("reCAPTCHA v3 (onzichtbaar)");
  else if (scriptSources.some((src) => /recaptcha/.test(src))) spamProtection.push("reCAPTCHA");
  if (has('.h-captcha, iframe[src*="hcaptcha"]') || scriptSources.some((src) => /hcaptcha/.test(src)))
    spamProtection.push("hCaptcha");
  if (has('.cf-turnstile, iframe[src*="challenges.cloudflare.com"]') || scriptSources.some((s) => /turnstile/.test(s)))
    spamProtection.push("Cloudflare Turnstile");

  return { forms, embeddedForm, spamProtection };
}

export interface RawOutcome {
  url: string;
  text: string;
  gfConfirmation: string | null;
  gfErrors: string[];
  formPresent: boolean;
  invalidFields: string[];
}

/** Leest na het versturen af wat er op de pagina staat (bevestiging, foutmeldingen, ongeldige velden). */
export function readOutcome(arg: { formIndex: number; gfFormId: number | null }): RawOutcome {
  const squash = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
  const confirmation = document.querySelector(
    arg.gfFormId !== null
      ? `#gform_confirmation_message_${arg.gfFormId}, .gform_confirmation_message`
      : ".gform_confirmation_message",
  );
  // Gravity Forms-fouten per veld: "E-mailadres: The email address entered is invalid."
  let gfErrors = Array.from(document.querySelectorAll(".gfield_error")).map((field) => {
    const labelEl = field.querySelector(".gfield_label");
    let label = "";
    if (labelEl) {
      const copy = labelEl.cloneNode(true) as Element;
      copy.querySelectorAll(".gfield_required").forEach((el) => el.remove());
      label = squash(copy.textContent).replace(/\((vereist|verplicht|required)\)/gi, "").replace(/\*/g, "").trim();
    }
    const message = squash(field.querySelector(".gfield_validation_message, .validation_message")?.textContent);
    return label && message ? `${label}: ${message}` : message || label;
  });
  gfErrors = gfErrors.filter((t) => t !== "");
  // Geen fout per veld (bijv. een algemene fout): dan de algemene melding, één keer.
  if (gfErrors.length === 0) {
    const summary =
      document.querySelector(".gform_submission_error") ?? document.querySelector(".gform_validation_errors");
    const text = squash(summary?.textContent);
    if (text) gfErrors = [text];
  }
  const form = document.querySelector(`[data-pdk-form="${arg.formIndex}"]`);
  const invalidFields = form
    ? Array.from(form.querySelectorAll("input:invalid, textarea:invalid, select:invalid")).map(
        (el) => (el as HTMLInputElement).name || el.id,
      )
    : [];
  return {
    url: location.href,
    text: document.body?.innerText ?? "",
    gfConfirmation: confirmation ? squash(confirmation.textContent) : null,
    gfErrors: [...new Set(gfErrors)],
    formPresent: form !== null,
    invalidFields,
  };
}
