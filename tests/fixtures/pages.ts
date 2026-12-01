// Nagebootste pagina's voor de tests. De Gravity Forms-HTML volgt de opmaak van Gravity Forms 2.5+.

const page = (body: string, head = "") =>
  `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Contact</title>${head}</head><body>${body}</body></html>`;

const honeypotCss = `<style>.gform_validation_container{display:none!important;position:absolute!important;left:-9000px}</style>`;

export const gravityFormPage = page(
  `
  <h1>Contact</h1>
  <div class="gform_wrapper gravity-theme" id="gform_wrapper_1">
    <h2 class="gform_title">Contactformulier</h2>
    <form method="post" id="gform_1" action="/contact/">
      <div class="gform-body gform_body">
        <div id="gform_fields_1" class="gform_fields">
          <div id="field_1_1" class="gfield gfield--type-text gfield_contains_required">
            <label class="gfield_label" for="input_1_1">Naam<span class="gfield_required"><span class="gfield_required_text">(Vereist)</span></span></label>
            <div class="ginput_container"><input name="input_1" id="input_1_1" type="text" aria-required="true"></div>
          </div>
          <div id="field_1_2" class="gfield gfield--type-email gfield_contains_required">
            <label class="gfield_label" for="input_1_2">E-mail<span class="gfield_required">*</span></label>
            <div class="ginput_container"><input name="input_2" id="input_1_2" type="email" aria-required="true"></div>
          </div>
          <div id="field_1_3" class="gfield gfield--type-phone">
            <label class="gfield_label" for="input_1_3">Telefoon</label>
            <div class="ginput_container"><input name="input_3" id="input_1_3" type="tel"></div>
          </div>
          <div id="field_1_4" class="gfield gfield--type-textarea gfield_contains_required">
            <label class="gfield_label" for="input_1_4">Bericht<span class="gfield_required">*</span></label>
            <div class="ginput_container"><textarea name="input_4" id="input_1_4" aria-required="true"></textarea></div>
          </div>
          <div id="field_1_5" class="gfield gfield--type-honeypot gform_validation_container">
            <label class="gfield_label" for="input_1_5">Comments</label>
            <div class="ginput_container"><input name="input_5" id="input_1_5" type="text"></div>
          </div>
          <div id="field_1_6" class="gfield gfield--type-text" style="display:none">
            <label class="gfield_label" for="input_1_6">Bedrijfsnaam (voorwaardelijk verborgen)</label>
            <div class="ginput_container"><input name="input_6" id="input_1_6" type="text"></div>
          </div>
        </div>
      </div>
      <div class="gform_footer"><input type="submit" id="gform_submit_button_1" class="gform_button button" value="Verzenden"></div>
    </form>
  </div>`,
  honeypotCss,
);

export const gravityFormWithProblemsPage = page(`
  <div class="gform_wrapper" id="gform_wrapper_2">
    <form method="post" id="gform_2">
      <div class="gform_fields">
        <div id="field_2_1" class="gfield gfield--type-textarea gfield_contains_required">
          <label class="gfield_label" for="input_2_1">Vraag</label>
          <textarea id="input_2_1" name="input_1" aria-required="true"></textarea>
        </div>
        <div id="field_2_2" class="gfield gfield--type-fileupload gfield_contains_required">
          <label class="gfield_label" for="input_2_2">Bijlage</label>
          <input type="file" id="input_2_2" name="input_2" aria-required="true">
        </div>
        <div id="field_2_3" class="gfield gfield--type-captcha">
          <label class="gfield_label">CAPTCHA</label>
          <div class="ginput_container ginput_recaptcha"><div class="g-recaptcha" style="width:304px;height:78px"></div></div>
        </div>
      </div>
      <button type="submit">Verstuur</button>
    </form>
  </div>`);

/** Nieuwsbrief (1 veld) in de footer + het echte contactformulier. */
export const twoGravityFormsPage = page(`
  <div class="gform_wrapper"><form id="gform_3">
    <div class="gform_fields">
      <div id="field_3_1" class="gfield gfield--type-email"><label class="gfield_label" for="i31">E-mail</label><input id="i31" type="email"></div>
    </div><input type="submit" class="gform_button" value="Aanmelden">
  </form></div>
  <div class="gform_wrapper"><form id="gform_1">
    <div class="gform_fields">
      <div id="field_1_1" class="gfield gfield--type-text"><label class="gfield_label" for="i11">Naam</label><input id="i11" type="text"></div>
      <div id="field_1_2" class="gfield gfield--type-textarea"><label class="gfield_label" for="i12">Bericht</label><textarea id="i12"></textarea></div>
    </div><input type="submit" class="gform_button" value="Verzenden">
  </form></div>`);

export const contactForm7Page = page(`
  <div class="wpcf7" id="wpcf7-f5-p2-o1">
    <form action="/contact/#wpcf7-f5-p2-o1" method="post" class="wpcf7-form init">
      <p><label>Naam<br><input type="text" name="your-name"></label></p>
      <p><label>E-mail<br><input type="email" name="your-email"></label></p>
      <p><label>Bericht<br><textarea name="your-message"></textarea></label></p>
      <p><input type="submit" value="Verzenden"></p>
    </form>
  </div>`);

export const plainFormPage = page(`
  <form method="post" action="/verstuur.php">
    <input type="text" name="naam" placeholder="Naam">
    <input type="email" name="email" placeholder="E-mail">
    <textarea name="bericht"></textarea>
    <button>Versturen</button>
  </form>`);

/** Alleen een zoekveld en een nieuwsbriefveld: telt niet als contactformulier. */
export const noContactFormPage = page(`
  <form role="search" action="/"><input type="search" name="s"><button>Zoeken</button></form>
  <form action="/nieuwsbrief"><input type="email" name="email"><button>Aanmelden</button></form>
  <p>Bel ons op 012-3456789.</p>`);

export const recaptchaV3Page = page(
  `<form id="gform_1"><div class="gfield gfield--type-textarea" id="field_1_1"><label class="gfield_label">Bericht</label><textarea></textarea></div><input type="submit" class="gform_button"></form>`,
  `<script src="https://www.google.com/recaptcha/api.js?render=abc123"></script>`,
);
