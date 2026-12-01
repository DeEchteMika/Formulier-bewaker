// Deze functie draait IN de browser (via page.evaluate) en beschrijft wat er op de pagina staat.
// Ze mag daarom niets van buiten gebruiken: geen imports, geen variabelen van buiten de functie.

export interface RawField {
  id: string; // GF-veld-id, bijv. "field_1_3"
  label: string;
  type: string; // GF-veldtype, bijv. "text", "email", "textarea", "captcha"
  required: boolean;
}

export interface RawGravityForm {
  formId: number;
  title: string;
  fields: RawField[];
  hasHoneypot: boolean;
  hasSubmitButton: boolean;
  pageCount: number; // > 1 bij een formulier met meerdere pagina's
  hasTextarea: boolean;
}

export interface RawAnalysis {
  gravityForms: RawGravityForm[];
  otherForms: { plugin: string | null; fieldCount: number }[];
  embeddedForm: string | null; // extern formulier in een iframe (Google Forms, HubSpot, ...)
  spamProtection: string[];
}

export function analyzePage(): RawAnalysis {
  const isVisible = (el: Element): boolean => {
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = (el as HTMLElement).getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const INPUTS =
    'input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="number"], input[type="url"], textarea, select';
  const visibleInputs = (root: Element) => Array.from(root.querySelectorAll(INPUTS)).filter(isVisible);

  // --- Gravity Forms ---
  const gravityForms: RawGravityForm[] = [];
  const gfFormElements = Array.from(document.querySelectorAll("form")).filter(
    (form) => /^gform_\d+$/.test(form.id) && isVisible(form),
  );

  for (const form of gfFormElements) {
    const fields: RawField[] = [];
    let hasHoneypot = false;

    for (const field of Array.from(form.querySelectorAll(".gfield"))) {
      const typeClass = Array.from(field.classList).find((c) => c.startsWith("gfield--type-"));
      let type = typeClass ? typeClass.slice("gfield--type-".length) : "";

      if (type === "honeypot" || field.classList.contains("gform_validation_container")) {
        hasHoneypot = true;
        continue;
      }
      if (!isVisible(field)) continue; // verborgen velden (ook voorwaardelijke) worden niet ingevuld

      // Oudere Gravity Forms-versies hebben geen gfield--type-klasse: leid het type af van het invoerveld.
      if (type === "") {
        if (field.querySelector("textarea")) type = "textarea";
        else if (field.querySelector('input[type="email"]')) type = "email";
        else if (field.querySelector('input[type="tel"]')) type = "phone";
        else if (field.querySelector('input[type="file"]')) type = "fileupload";
        else if (field.querySelector("select")) type = "select";
        else if (field.querySelector('input[type="checkbox"]')) type = "checkbox";
        else if (field.querySelector('input[type="radio"]')) type = "radio";
        else if (field.querySelector(".g-recaptcha, .ginput_recaptcha")) type = "captcha";
        else if (field.querySelector("input")) type = "text";
        else type = "html";
      }
      if (type === "html" || type === "section" || type === "page" || type === "hidden") continue;

      const labelEl = field.querySelector(".gfield_label");
      let label = "";
      if (labelEl) {
        const clone = labelEl.cloneNode(true) as Element;
        clone.querySelectorAll(".gfield_required").forEach((el) => el.remove());
        label = (clone.textContent ?? "").replace(/\s+/g, " ").trim();
      }

      const required =
        field.classList.contains("gfield_contains_required") ||
        field.querySelector('[aria-required="true"], [required]') !== null;

      fields.push({ id: field.id, label, type, required });
    }

    const wrapper = form.closest(".gform_wrapper");
    const title = (wrapper?.querySelector(".gform_title")?.textContent ?? "").trim();

    gravityForms.push({
      formId: Number(form.id.slice("gform_".length)),
      title,
      fields,
      hasHoneypot,
      hasSubmitButton: form.querySelector('.gform_button, input[type="submit"], button[type="submit"]') !== null,
      pageCount: Math.max(1, form.querySelectorAll(".gform_page").length),
      hasTextarea: form.querySelector("textarea") !== null,
    });
  }

  // --- Andere formulieren (geen Gravity Forms) ---
  // Telt alleen formulieren die op een contactformulier lijken: een tekstvak, of minstens 2 zichtbare velden.
  // Zoekformulieren, inlogformulieren en nieuwsbriefvelden (1 veld) tellen niet mee.
  const otherForms: RawAnalysis["otherForms"] = [];
  for (const form of Array.from(document.querySelectorAll("form"))) {
    if (/^gform_\d+$/.test(form.id)) continue;
    if (form.getAttribute("role") === "search" || form.closest('[role="search"]')) continue;
    if (form.querySelector('input[type="password"]')) continue;
    const inputs = visibleInputs(form);
    const looksLikeContactForm = inputs.some((el) => el.tagName === "TEXTAREA") || inputs.length >= 2;
    if (!looksLikeContactForm) continue;

    let plugin: string | null = null;
    if (form.closest(".wpcf7")) plugin = "Contact Form 7";
    else if (form.matches(".wpforms-form") || form.closest(".wpforms-container")) plugin = "WPForms";
    else if (form.matches(".elementor-form") || form.closest(".elementor-widget-form")) plugin = "Elementor";
    else if (form.closest(".nf-form-cont")) plugin = "Ninja Forms";
    else if (form.closest(".frm_forms")) plugin = "Formidable Forms";
    else if (form.matches(".frm-fluent-form, .fluent_form") || form.closest(".fluentform")) plugin = "Fluent Forms";
    else if (form.matches(".hs-form") || form.closest(".hbspt-form")) plugin = "HubSpot";
    otherForms.push({ plugin, fieldCount: inputs.length });
  }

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

  return { gravityForms, otherForms, embeddedForm, spamProtection };
}
