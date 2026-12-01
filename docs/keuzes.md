# Formulier-bewaker: gebruikte tools, talen en libraries

Dit document beschrijft welke tools, talen en libraries de Formulier-bewaker gebruikt en waarom.
Het is het enige document met deze keuzes en is bedoeld om door te sturen.

- **Status:** vastgesteld (stap 1)
- **Laatst bijgewerkt:** 2026-12-01

---

## Overzicht

| Onderdeel | Keuze | Waarom (kort) |
|---|---|---|
| Programmeertaal | TypeScript op Node.js 24 (LTS) | Playwright is in TypeScript gemaakt, één taal voor alles, sluit aan bij webwerk |
| Formulier invullen en versturen | Playwright (Chromium, onzichtbaar) | Test het formulier zoals een bezoeker het gebruikt, inclusief JavaScript/AJAX |
| Planning van tests | Eigen planner in de app + Windows Taakplanner | Ondersteunt willekeurige tijdvakken, max. 1 test per dag en het inhalen van gemiste tests |
| Opslag van sites en resultaten | SQLite via `better-sqlite3` | Eén bestand, geen databaseserver, volwassen en snel |
| Webinterface en overzicht | Fastify + Eta-templates | Lichte webserver met simpele HTML-pagina's op `localhost` |
| Mailbox controleren | IMAP via `imapflow` | Werkt met vrijwel elke mailbox, actief onderhouden |
| Meldingen | Slack Incoming Webhook + mail via `nodemailer` | Webhook is één URL; nodemailer is de standaard voor mail in Node |
| Inloggegevens buiten de code | `.env` (ingebouwd in Node) + `zod` | Geheimen staan niet in de code; ontbrekende of foute instellingen vallen direct op |
| Automatische tests van de code | Vitest | Snel, werkt direct met TypeScript |
| Installatie | npm | Zit bij Node; `npm install` installeert alles, ook de browser |
| Testsites | Staging-sites van PDK met Gravity Forms | Lijken het meest op echte klantsites |

---

## Waarom TypeScript en niet Python?

Python en TypeScript zijn allebei geschikt. De vergelijking hieronder laat per onderdeel zien wat de tool in elke taal zou gebruiken.

| Onderdeel | Python | TypeScript (gekozen) |
|---|---|---|
| Formulier invullen | Playwright | Playwright |
| Opslag | SQLite (`sqlite3`, ingebouwd) | SQLite (`better-sqlite3`) |
| Interface | FastAPI + Jinja2 | Fastify + Eta |
| Mailbox | `imap-tools` | `imapflow` |
| Mail versturen | `smtplib` (ingebouwd) | `nodemailer` |
| Planning | eigen planner | eigen planner |
| Geheimen | `pydantic-settings` | `.env` (ingebouwd) + `zod` |
| Installatie | `uv` | `npm install` |

**Voordelen van TypeScript (doorslaggevend):**

1. **Playwright is in TypeScript gemaakt.** De documentatie, voorbeelden en hulpmiddelen (zoals `codegen`, dat code opneemt terwijl je een formulier doorklikt) zijn daar het sterkst, en nieuwe functies verschijnen daar als eerste.
2. **Sluit aan bij het werk van een webbureau.** JavaScript/TypeScript wordt toch al gebruikt voor websites; kennis van deze tool is ook elders bruikbaar en andere collega's kunnen de code lezen.
3. **Al geïnstalleerd en ondersteund.** Node.js 24 is de huidige LTS-versie en voert TypeScript direct uit, zonder aparte bouwstap. De geïnstalleerde Python-versie (3.10) krijgt sinds oktober 2026 geen beveiligingsupdates meer en had eerst bijgewerkt moeten worden.
4. **Eén taal voor alles:** planner, browserautomatisering en webinterface.
5. **Typecontrole.** TypeScript vangt fouten (bijvoorbeeld een verkeerd veldnaam of ontbrekende instelling) al tijdens het schrijven, niet pas als de test om 03:00 draait.

**Voordelen van Python (niet doorslaggevend):**

1. **Iets eenvoudiger.** Code loopt gewoon van boven naar beneden; in TypeScript gebruik je overal `async/await`.
2. **Meer ingebouwd.** SQLite en mail versturen zitten standaard in Python, waardoor er minder externe libraries nodig zijn.

Deze voordelen wegen minder zwaar: `async/await` is standaard in modern JavaScript, en de extra libraries in TypeScript zijn breed gebruikt en goed onderhouden.

---

## Onderbouwing per onderdeel

### 1. Programmeertaal: TypeScript op Node.js 24

- **Moet kunnen:** draaien op Windows (en later een server), browserautomatisering, een webinterface, een planner en mail in één programma.
- **Keuze:** TypeScript, uitgevoerd met Node.js 24 (LTS).
- **Waarom:** zie hierboven. Node 24 voert `.ts`-bestanden direct uit (*type stripping*). Voor de typecontrole draait `tsc --noEmit` apart, bijvoorbeeld vóór een commit.
- **Afgewogen alternatieven:**
  - *Python:* even geschikt, zie de vergelijking hierboven.
  - *PHP/Laravel:* past bij de WordPress-wereld, maar browserautomatisering in PHP (Laravel Dusk, Symfony Panther) is beperkter dan Playwright en vooral bedoeld om je eigen app te testen.
  - *C#/.NET:* Playwright bestaat ook voor .NET, maar het geheel is zwaarder dan nodig voor een kleine lokale tool.

### 2. Formulier invullen en versturen: Playwright

- **Moet kunnen:** pagina openen (ook als het formulier via JavaScript laadt), Gravity Forms herkennen, velden invullen, versturen en de bevestiging of foutmelding op de pagina lezen. Bij een onbekend formulier een duidelijke melding geven. Andere formulieren worden alleen ingevuld als elk verplicht veld zeker herkend wordt (zie `docs/beslissingen.md`).
- **Keuze:** Playwright met een onzichtbare (headless) Chromium-browser.
- **Waarom:**
  - Gravity Forms verstuurt formulieren vaak via AJAX en gebruikt JavaScript voor validatie en voorwaardelijke velden. Een echte browser doet precies wat een bezoeker doet; als het voor de tool werkt, werkt het voor de bezoeker.
  - Gravity Forms heeft herkenbare HTML (`gform_wrapper`, `gform_fields`, veldtypes per `gfield`). Daarmee kan de tool betrouwbaar vaststellen of het een Gravity Forms-formulier is, en anders melden dat het formulier onbekend is.
  - Bij een fout maakt Playwright een screenshot. Dat is direct bewijs bij een melding.
  - Wacht automatisch tot elementen zichtbaar en klikbaar zijn, waardoor de tests minder snel onterecht mislukken.
- **Afgewogen alternatieven:**
  - *Direct een HTTP-verzoek sturen (fetch + HTML uitlezen met cheerio):* lichter en sneller, maar slaat JavaScript, AJAX-verzending en beveiligingstokens over. Test daardoor niet wat de bezoeker ervaart en breekt sneller bij wijzigingen in het formulier.
  - *Puppeteer:* vergelijkbaar, maar alleen voor Chrome en met minder hulpmiddelen (geen automatisch wachten, geen codegen).
  - *Selenium:* ouder en trager, vraagt een losse driver per browser.

### 3. Planning van tests: eigen planner + Windows Taakplanner

- **Moet kunnen:** per site een vast tijdstip of een willekeurig moment binnen een tijdvak, dagelijks of alleen op werkdagen. Maximaal één test per formulier per dag. Gemiste tests inhalen na het opstarten.
- **Keuze:** de tool berekent per site het volgende testmoment en slaat dat op in de database. Elke minuut kijkt hij of er een test aan de beurt is. Windows Taakplanner start de tool automatisch bij het inloggen.
- **Waarom:**
  - Een willekeurig moment binnen een tijdvak past niet in een standaard cron-schema. Een eigen berekening is eenvoudiger dan een library ombuigen.
  - Omdat het geplande moment in de database staat, ziet de tool na het opstarten welke tests vandaag gemist zijn. Die worden ingehaald, maar alleen als het formulier die dag nog niet getest is (max. 1 per dag).
  - Taakplanner zit in Windows, er is niets extra te installeren.
- **Afgewogen alternatieven:**
  - *`node-cron` / `croner`:* goed voor vaste tijden, maar onthouden niet wat er gemist is en ondersteunen geen willekeurig tijdvak.
  - *Elke test als losse taak in Windows Taakplanner:* dan zouden sites niet via de interface te beheren zijn zonder Windows-instellingen te wijzigen.
  - *Job-queue met Redis (BullMQ):* vraagt een extra server; te zwaar voor een lokale tool.

### 4. Opslag van sites en resultaten: SQLite via better-sqlite3

- **Moet kunnen:** sites, instellingen en testresultaten bewaren (minimaal 30 dagen historie), zonder aparte databaseserver.
- **Keuze:** SQLite-database in één bestand, aangesproken met `better-sqlite3`.
- **Waarom:**
  - Geen databaseserver nodig: één bestand in de map `data/`, makkelijk te back-uppen of te verhuizen.
  - `better-sqlite3` is de meest gebruikte en snelste SQLite-library voor Node, al jaren stabiel.
  - Versie 12: die downloadt bij `npm install` een kant-en-klaar bestand voor het besturingssysteem. Bij versie 13 ging npm bij een schone installatie (vanuit `package-lock.json`) toch compileren, wat Visual Studio C++-tools vereist; zie "Wijzigingen in keuzes".
- **Afgewogen alternatieven:**
  - *`node:sqlite` (ingebouwd in Node):* geen extra library nodig, maar is in Node 24 nog als experimenteel gemarkeerd (getest: Node toont een waarschuwing). De werking kan nog veranderen; daarom nu niet gekozen. Kan later eenvoudig worden overgezet, omdat de werking vrijwel gelijk is.
  - *MySQL/PostgreSQL:* vraagt een server die moet draaien en geconfigureerd worden; onnodig voor een lokale tool.
  - *JSON-bestanden:* eenvoudig, maar zoeken in 30 dagen historie en gelijktijdig schrijven worden snel foutgevoelig.

### 5. Webinterface en overzicht: Fastify + Eta

- **Moet kunnen:** sites toevoegen, wijzigen en uitschakelen zonder code aan te passen. Per site de laatste status en de historie van 30 dagen tonen.
- **Keuze:** Fastify als webserver op `localhost`, met HTML-pagina's die op de server worden opgebouwd met de template-library Eta. Invoer wordt gecontroleerd met `zod`.
- **Waarom:**
  - De planner en de webinterface draaien in hetzelfde programma; er hoeft maar één ding te worden gestart.
  - Gewone HTML-pagina's met formulieren zijn genoeg voor dit beheer. Geen bouwstap, geen apart frontend-project.
  - Fastify is snel, actief onderhouden en heeft goede TypeScript-ondersteuning.
- **Afgewogen alternatieven:**
  - *Express:* bekender, maar ouder en zwakkere TypeScript-ondersteuning.
  - *React/Vue/Next.js:* veel meer onderdelen en een bouwstap, terwijl de interface eenvoudig is.

### 6. Mailbox controleren: IMAP via imapflow

- **Moet kunnen:** in een testmailbox nagaan of de mail met de testcode binnen 15 minuten is aangekomen.
- **Keuze:** IMAP met `imapflow`. De tool zoekt op de unieke testcode en controleert of de mail binnen 15 minuten na verzending binnen is.
- **Waarom:**
  - IMAP werkt met vrijwel elke mailbox (eigen domein, Microsoft 365, Gmail).
  - `imapflow` is modern, actief onderhouden en komt van dezelfde maker als `nodemailer`.
- **Afgewogen alternatieven:**
  - *Gmail API / Microsoft Graph:* krachtiger, maar vast aan één aanbieder en met een ingewikkelder inlogproces (OAuth).
  - *`node-imap`:* ouder en niet meer actief onderhouden.
- **Aandachtspunt:** een formulier stuurt de mail normaal naar de klant, niet naar de testmailbox. Hoe de testmail in de testmailbox komt, staat als open vraag in `docs/beslissingen.md`.

### 7. Meldingen: Slack Incoming Webhook + nodemailer

- **Moet kunnen:** bij een mislukte test binnen 30 minuten een melding sturen met de site, het formulier en de oorzaak.
- **Keuze:** Slack via een Incoming Webhook (met de ingebouwde `fetch` van Node) en mail via `nodemailer` over SMTP. Beide zijn in te stellen; welke gebruikt worden, hangt af van wat er in `.env` staat. Daarnaast verschijnt elke melding altijd in het dashboard (linkerbalk en pagina Meldingen), zodat er ook zonder Slack of mail niets gemist wordt.
- **Waarom:**
  - Een Incoming Webhook is één URL; er hoeft geen Slack-app met rechten gebouwd te worden.
  - `nodemailer` is de standaard voor mail versturen in Node en werkt met elke SMTP-server.
  - Melding direct na de mislukte test. De langste route is een mail die niet aankomt: na 15 minuten wachten volgt de melding, ruim binnen de eis van 30 minuten.
- **Afgewogen alternatieven:**
  - *Slack-app met bot-token:* meer mogelijkheden (bijv. reageren op meldingen), maar meer opzetwerk en rechtenbeheer.

### 8. Inloggegevens en API-sleutels: .env + zod

- **Moet kunnen:** wachtwoorden en sleutels buiten de code houden.
- **Keuze:** een `.env`-bestand, ingelezen met de ingebouwde functie van Node (`process.loadEnvFile`). Bij het opstarten controleert `zod` of alle instellingen aanwezig en geldig zijn.
- **Waarom:**
  - `.env` staat in `.gitignore` en komt nooit in versiebeheer. `.env.example` laat zien welke instellingen nodig zijn, zonder echte waarden.
  - Geen extra library (zoals `dotenv`) nodig.
  - Een ontbrekend wachtwoord geeft direct bij het opstarten een duidelijke foutmelding, niet pas bij de eerste test.
- **Afgewogen alternatieven:**
  - *Windows Credential Manager:* veiliger, maar lastiger op een andere computer of server.

### 9. Automatische tests van de code: Vitest

- **Moet kunnen:** vooral de planner controleren (tijdvakken, werkdagen, max. 1 per dag, gemiste tests), zonder dagen te wachten.
- **Keuze:** Vitest.
- **Waarom:** snel, werkt direct met TypeScript en kan de klok "verzetten" om tijdafhankelijke logica te testen.
- **Afgewogen alternatieven:** *Jest:* bekend, maar vraagt extra configuratie voor TypeScript. *`node:test` (ingebouwd):* kan ook, maar heeft minder hulpmiddelen.

### 10. Installatie: npm

- **Moet kunnen:** met de README op een andere computer te installeren.
- **Keuze:** npm (zit bij Node). `npm install` installeert alle libraries en haalt daarna automatisch de Chromium-browser voor Playwright op (`postinstall`-script).
- **Waarom:** geen extra tool nodig; de exacte versies liggen vast in `package-lock.json`, waardoor een andere computer dezelfde versies krijgt.
- **Afgewogen alternatieven:** *pnpm:* sneller, maar een extra tool om te installeren.

### 11. Testsites

- **Moet kunnen:** 3 WordPress-sites met Gravity Forms waarop de tool 5 werkdagen getest wordt.
- **Keuze:** bestaande staging-sites van PDK op de eigen servers, met de betaalde Gravity Forms-licentie.
- **Waarom:**
  - Ze lijken het meest op de echte klantsites (zelfde hosting, plugins en thema's), dus de test zegt meer dan een kale lokale installatie.
  - Er hoeft geen lokale WordPress-omgeving opgezet te worden; de tool zelf draait wel lokaal.
  - De Gravity Forms-notificaties zijn op staging vrij aan te passen zonder klanten te raken.
- **Afgewogen alternatieven:**
  - *Lokale WordPress-sites (Herd, LocalWP):* volledig in eigen hand, maar wijken af van de echte hosting en kunnen vaak niet zomaar echte mail versturen.

---

## Overige tools

Hulpmiddelen tijdens de ontwikkeling.

| Tool | Waarvoor |
|---|---|
| Git + GitHub (privé-repo) | Versiebeheer en back-up |
| GitHub Desktop | Commits en pushen |
| Claude Code | Hulp bij onderzoek, ontwerp en code schrijven |

---

## Wijzigingen in keuzes

Als een keuze later verandert, staat hier wat er veranderde en waarom.

| Datum | Wijziging | Reden |
|---|---|---|
| 2026-12-01 | `better-sqlite3` van versie 13 naar versie 12 | Bij het testen van de installatie op een "schone" computer (verse `git clone` + `npm install`) probeerde npm versie 13 zelf te compileren in plaats van het meegeleverde Windows-bestand te gebruiken. Dat lukt alleen met Visual Studio C++-tools, die op een gewone computer ontbreken. Versie 12 downloadt een kant-en-klaar bestand en installeert zonder extra tools. Zelfde library en code; alleen de versie verschilt. |
| 2026-12-01 | Naast Gravity Forms ook andere formulieren invullen (alleen als elk verplicht veld zeker herkend wordt) | Op verzoek; zie `docs/beslissingen.md`. Het blijft "niet gokken bij een onbekend formulier". |
