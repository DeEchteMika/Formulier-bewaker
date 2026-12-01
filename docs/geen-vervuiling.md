# Testinzendingen buiten het CRM en de mailbox van de klant houden

Uit de opdracht: *"Testinzendingen mogen niet als leads in het CRM of de mailbox van de klant terechtkomen. Zoek uit hoe je ze filtert op de testcode."*

Dit document beschrijft **waar een testinzending overal terecht kan komen** en **hoe je hem per plek tegenhoudt**. Het instellen gebeurt per klantsite in WordPress, eenmalig, vóórdat de site aan de Formulier-bewaker wordt toegevoegd.

> De menunamen hieronder zijn vertaald; in een Engelstalige WordPress heten ze bijv. *Settings → Notifications → Enable conditional logic*. De exacte Nederlandse vertaling kan per Gravity Forms-versie iets verschillen.

## Waarop filter je?

Elke testinzending bevat in het bericht (of onderwerp) de testcode:

```
PDK-FORMTEST-2026-12-01-R17 — automatische test, niet beantwoorden
```

Het vaste deel **`PDK-FORMTEST`** is genoeg om op te filteren. Echte bezoekers typen dat niet.

Daarnaast is elk bezoek van de tool herkenbaar aan **`PDK-Formulier-bewaker`** in de user-agent van de browser (handig voor analytics, zie punt 5).

## Waar komt een testinzending terecht?

| # | Plek | Risico | Oplossing |
|---|---|---|---|
| 1 | **Notificatie naar de klant** (de mail "nieuw contactverzoek") | Klant krijgt elke dag een testmail | Voorwaarde op de notificatie |
| 2 | **Bevestigingsmail aan de invuller** | Gaat naar het test-e-mailadres; geen probleem voor de klant | Niets nodig (of ook uitzetten, zie punt 2) |
| 3 | **CRM- en mailingkoppelingen** (HubSpot, ActiveCampaign, Mailchimp, Zoho, Zapier, Webhooks …) | Test wordt een lead/contact in het CRM | Voorwaarde op elke koppeling (feed) |
| 4 | **Inzendingen in WordPress** (Formulieren → Inzendingen) | Lijst met testinzendingen tussen echte leads | Automatisch verwijderen of periodiek opruimen |
| 5 | **Conversiemeting** (Google Analytics 4, Google Ads, Meta via Google Tag Manager) | Elke test telt als conversie: vertekent rapportages en campagnes | Uitzondering in Tag Manager op de user-agent |

## 1. Notificatie naar de klant: alleen voor echte inzendingen

In Gravity Forms: **Formulier → Instellingen → Notificaties → (de notificatie naar de klant) → Voorwaardelijke logica inschakelen**.

- *Verstuur deze notificatie als* **alle** volgende overeenkomen:
- **[Bericht]** · **bevat niet** · `PDK-FORMTEST`

> Is er geen "bevat niet"-operator beschikbaar voor het veld, gebruik dan het veld waar de code in staat met *is niet* op een vaste waarde, of gebruik de code-oplossing onderaan.

**Plus een aparte notificatie naar de testmailbox** (nodig voor de mailcontrole, stap 7):

- Nieuwe notificatie, *Verzenden naar* = het adres van de testmailbox.
- Voorwaardelijke logica: **[Bericht]** · **bevat** · `PDK-FORMTEST`.
- Onderwerp bijv. `Formuliertest {Bericht:3}` (veld-ID aanpassen), zodat de testcode ook in het onderwerp staat.

Zo komt een testinzending **alleen** in de testmailbox, en een echte inzending **alleen** bij de klant. Dit bewijst bovendien dat de site echt mail kan versturen via dezelfde weg als de klantmail.

## 2. Bevestigingsmail aan de invuller

Gaat naar het ingevulde e-mailadres (`TEST_EMAIL`), dus niet naar de klant. Wil je hem toch tegenhouden (bijv. omdat het adres niet bestaat en de mailserver van de site daar foutmeldingen van krijgt): dezelfde voorwaarde als bij punt 1 (**bevat niet** `PDK-FORMTEST`).

## 3. CRM- en mailingkoppelingen

Elke Gravity Forms-koppeling (in Gravity Forms een *feed*: HubSpot, ActiveCampaign, Mailchimp, Zoho CRM, Zapier, Webhooks …) heeft onderaan de instelling **Voorwaardelijke logica** (*Process this feed if*).

Per koppeling: **Formulier → Instellingen → [naam koppeling] → (feed) → Voorwaardelijke logica inschakelen**:

- **[Bericht]** · **bevat niet** · `PDK-FORMTEST`

Let op:
- **Elke** koppeling apart instellen; één vergeten = testleads in dat systeem.
- **Zapier/Make:** de voorwaarde in Gravity Forms is genoeg. Wordt de Zap ergens anders getriggerd (bijv. vanuit de mailbox), zet dan in de Zap een *Filter*-stap: Bericht *does not contain* `PDK-FORMTEST`.
- **Koppelingen buiten Gravity Forms** (bijv. een CRM dat zelf de klantmailbox uitleest): daar een regel/filter op `PDK-FORMTEST` instellen. Met punt 1 ingesteld komt de testmail niet in de klantmailbox, dus dit is meestal niet nodig.

## 4. Inzendingen in WordPress opruimen

Gravity Forms bewaart elke inzending, ook testinzendingen. Opties, van eenvoudig naar automatisch:

1. **Handmatig:** Formulieren → Inzendingen → zoeken op `PDK-FORMTEST` → alles selecteren → Naar prullenbak. Bijv. één keer per maand.
2. **Bewaartermijn van Gravity Forms** (Formulier → Instellingen → Persoonsgegevens): inzendingen na X dagen automatisch verwijderen. Let op: geldt voor **alle** inzendingen, dus alleen als de klant dat ook wil voor echte leads.
3. **Automatisch alleen testinzendingen verwijderen** met een klein stukje code (bijv. in een must-use-plugin), dat de inzending verwijdert nádat notificaties en koppelingen zijn verwerkt:

```php
<?php
// mu-plugins/pdk-formtest-opruimen.php
// Verwijdert testinzendingen van de Formulier-bewaker direct na verwerking.
add_action( 'gform_after_submission', function ( $entry, $form ) {
    foreach ( $entry as $value ) {
        if ( is_string( $value ) && strpos( $value, 'PDK-FORMTEST' ) !== false ) {
            GFAPI::delete_entry( $entry['id'] );
            return;
        }
    }
}, 99, 2 );
```

Gravity Forms waarschuwt dat inzendingen pas verwijderd mogen worden als notificaties en koppelingen klaar zijn. Daarom prioriteit 99 (zo laat mogelijk). Koppelingen die op de achtergrond draaien, zijn voor testinzendingen al uitgezet door punt 3.

## 5. Conversiemeting (Google Analytics, Google Ads, Meta)

Na een geslaagde test komt de tool op de bedankpagina of ziet hij de bevestiging, en dat kan als **conversie** worden gemeten. Voor PDK als marketingbureau is dit belangrijk: testconversies vertekenen rapportages en de optimalisatie van advertentiecampagnes.

Oplossing in **Google Tag Manager**:
1. Variabelen → Nieuw → *JavaScript-variabele* `navigator.userAgent` (naam bijv. *User Agent*).
2. Nieuwe trigger (uitzondering): *Aangepaste gebeurtenis* of *Alle pagina's* waarbij **User Agent bevat `PDK-Formulier-bewaker`**.
3. Voeg die trigger als **uitzondering** toe aan de conversietags (GA4-gebeurtenis "generate_lead", Google Ads-conversie, Meta Lead).

Zonder Tag Manager: in GA4 kun je dit niet achteraf filteren op user-agent; dan blijft alleen Tag Manager of een filter in de site-code over.

## Checklist per klantsite (vóór toevoegen aan de Formulier-bewaker)

- [ ] Notificatie naar de klant: voorwaarde *Bericht bevat niet `PDK-FORMTEST`*
- [ ] Extra notificatie naar de testmailbox: voorwaarde *Bericht bevat `PDK-FORMTEST`*
- [ ] Elke CRM-/mailingkoppeling: voorwaarde *bevat niet `PDK-FORMTEST`*
- [ ] Opruimen van testinzendingen geregeld (handmatig, bewaartermijn of code)
- [ ] Conversietags in Tag Manager: uitzondering op user-agent `PDK-Formulier-bewaker`
- [ ] Eén handmatige test (**Nu testen**) gedaan en gecontroleerd: niets bij de klant, wel in de testmailbox
- [ ] Accountmanager heeft de klant geïnformeerd

## Alternatief voor later: een kleine PDK-plugin met geheime sleutel

Bovenstaande werkt zonder code, maar moet per formulier en per koppeling ingesteld worden. Een alternatief (af te stemmen met de begeleider) is één kleine PDK-plugin op alle klantsites:

- De Formulier-bewaker stuurt bij elke test een **geheime sleutel** mee (een extra HTTP-header, ingesteld in `.env`).
- De plugin herkent die sleutel en zorgt er dan automatisch voor dat notificaties alleen naar de testmailbox gaan, koppelingen worden overgeslagen en de inzending wordt opgeruimd.
- Omdat de sleutel geheim is (anders dan de zichtbare testcode), kan de plugin voor testinzendingen ook **veilig de captcha/Akismet-controle overslaan**. Dat lost meteen het punt *spambeveiliging* uit de opdracht op zonder de beveiliging voor echte bezoekers te verzwakken.

Nadeel: een plugin die op alle klantsites onderhouden moet worden.

## Bronnen

- Gravity Forms: [Conditional Logic Object](https://docs.gravityforms.com/conditional-logic-object/) (operator *contains*), [Enabling Conditional Logic for Notifications](https://docs.gravityforms.com/enable-conditional-logic-for-notifications/)
- Gravity Forms: [GFFeedAddOn](https://docs.gravityforms.com/gffeedaddon/) (voorwaarde op koppelingen, *Process this feed if*)
- Gravity Forms: [Delete Entry Data after Submission](https://docs.gravityforms.com/delete-entry-data-after-submission/), [How to Automatically Delete Gravity Forms Entries](https://docs.gravityforms.com/how-to-automatically-delete-gravity-forms-entries/)
