# Formulier-bewaker

Lokale tool die automatisch testinzendingen verstuurt via de contactformulieren van klantsites en controleert of dat lukt. Zo valt een kapot formulier op voordat een klant zich afvraagt waarom er geen aanvragen meer binnenkomen.

> **Stand van zaken:** alle functies uit de opdracht zijn gebouwd: sites beheren, formulieren herkennen, invullen en versturen, planner, mailcontrole, overzicht met historie, en meldingen (dashboard, Slack, mail). Nog te doen: testen met een echte testmailbox, Slack en mail, en de testperiode van 5 werkdagen. Zie [`docs/plan.md`](docs/plan.md).

**Inhoud:** [Installatie](#installatie) · [Instellingen](#instellingen) · [Automatisch starten](#automatisch-starten) · [Gebruik](#gebruik) · [Planning en gemiste tests](#planning-en-gemiste-tests) · [Verhuizen naar een server](#verhuizen-naar-een-server) · [Problemen oplossen](#problemen-oplossen) · [Voor ontwikkelaars](#voor-ontwikkelaars)

## Installatie

Dit werkt op elke Windows-, macOS- of Linux-computer.

**Nodig:**
- [Node.js 24 (LTS)](https://nodejs.org/). Controleer met `node --version` (moet `v24` of hoger zijn).
- [Git](https://git-scm.com/).
- Ongeveer 500 MB vrije ruimte (libraries + browser).

**Stappen:**

```bash
git clone https://github.com/DeEchteMika/Formulier-bewaker.git
cd Formulier-bewaker
npm install
```

`npm install` installeert alle libraries en haalt daarna automatisch de onzichtbare Chrome-browser op waarmee de tool formulieren opent (± 200 MB, eenmalig).

Maak het instellingenbestand aan:

```bash
cp .env.example .env              # macOS / Linux
Copy-Item .env.example .env       # Windows (PowerShell)
```

De tool werkt ook met een lege `.env`; zie [Instellingen](#instellingen) voor wat je kunt invullen. Start de tool:

```bash
npm start
```

Je ziet dan:

```
Formulier-bewaker gestart.
  Dashboard: http://localhost:3000
```

Open **http://localhost:3000** in je browser. Stoppen: **Ctrl+C** in het terminalvenster.

De database en screenshots komen in de map `data/`. Die map staat niet in Git; maak er een back-up van als je de historie wilt bewaren.

## Instellingen

Wachtwoorden en sleutels staan in `.env`, nooit in de code. `.env` staat niet in Git. Een lege regel betekent: gebruik de standaardwaarde. Bij het opstarten controleert de tool alle instellingen; klopt er iets niet, dan stopt hij met een melding welke instelling fout is.

| Instelling | Standaard | Uitleg |
|---|---|---|
| `PORT` | `3000` | Poort van het dashboard. |
| `DATA_DIR` | `./data` | Map voor database en screenshots. |
| `TEST_EMAIL` | `pdk-formtest@example.com` | E-mailadres dat in formulieren wordt ingevuld. `example.com` is gereserveerd voor tests: mail komt nooit bij een echt persoon. |
| `TEST_EMAIL_FALLBACK` | _(leeg)_ | Reserve-adres voor één tweede poging als een formulier de inzending weigert (sommige sites keuren `example.com` af). **Moet een echt adres van PDK of jezelf zijn**: het formulier kan er een bevestigingsmail naartoe sturen. Leeg = geen tweede poging. |
| `MAILBOX_HOST`, `MAILBOX_PORT`, `MAILBOX_USER`, `MAILBOX_PASSWORD` | _(leeg)_, `993` | Testmailbox (IMAP) voor de mailcontrole. Poort 993 = versleuteld vanaf de start, 143 = STARTTLS. Staat aan als host, gebruiker en wachtwoord zijn ingevuld. |
| `MAILBOX_FOLDER` | `INBOX` | Map in de testmailbox waarin gezocht wordt. |
| `SLACK_WEBHOOK_URL` | _(leeg)_ | Slack Incoming Webhook: meldingen gaan dan ook naar dat Slack-kanaal. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | _(leeg)_, `587` | Mailserver om meldingen per mail te versturen (poort 465 = versleuteld vanaf de start). |
| `ALERT_EMAIL_TO`, `ALERT_EMAIL_FROM` | _(leeg)_ | Ontvanger en afzender van meldingsmails. Mail staat aan als `SMTP_HOST` én `ALERT_EMAIL_TO` zijn ingevuld. |

Instellingen worden alleen bij het opstarten gelezen: herstart de tool na een wijziging.

## Automatisch starten

De tool test alleen zolang hij draait. Laat hem daarom automatisch starten als je inlogt.

**Windows (eenvoudigst):**
1. Druk op **Win+R**, typ `shell:startup` en druk op Enter. De map *Opstarten* opent.
2. Klik met rechts in die map → **Nieuw → Snelkoppeling**.
3. Kies als locatie het bestand `formulier-bewaker.cmd` in de projectmap (bijv. `C:\Users\<naam>\source\formulier-bewaker\formulier-bewaker.cmd`) en klik **Voltooien**.
4. Optioneel: rechtsklik op de snelkoppeling → **Eigenschappen** → bij *Uitvoeren* kies **Geminimaliseerd**.

`formulier-bewaker.cmd` start de tool en schrijft alle meldingen naar `data\formulier-bewaker.log`. Bij de volgende keer inloggen start de tool vanzelf.

**Alternatief: Windows Taakplanner** (ook mogelijk als je niet ingelogd bent): maak een taak met trigger *Bij aanmelden* en als actie het programma `formulier-bewaker.cmd`, met *Beginnen in* = de projectmap.

**macOS / Linux:** start `npm start` via een LaunchAgent (macOS) of een systemd-gebruikersservice (Linux).

## Gebruik

### Overzicht

Bovenaan staat hoeveel actieve sites er zijn en bij hoeveel de laatste test gelukt of mislukt is. De tabel toont per site:
- de **laatste test** (gelukt, twijfel, mislukt) en wanneer;
- de **afgelopen 30 dagen**: één staafje per dag (groen = gelukt, oranje = twijfel, rood = mislukt, grijs = geen test). Beweeg erover voor de datum;
- de **planning** en wanneer de volgende test is.

Sites met een probleem staan bovenaan. Klik op een rij voor de sitepagina.

### Site toevoegen, wijzigen, uitschakelen, verwijderen

**Toevoegen:** klik op **+ Site toevoegen** en vul de domeinnaam in. Dat is genoeg: de tool zoekt standaard op `[domein]/contact/`. Je mag ook een volledige link plakken. Optioneel:

| Instelling | Uitleg |
|---|---|
| Afwijkende formulier-URL | Als het formulier niet op `/contact/` staat. Een volledige URL of een pad (`/offerte/`). |
| Frequentie | Alleen werkdagen (standaard), dagelijks, of alleen handmatig (geen planning). |
| Testmoment | Een willekeurig moment binnen een tijdvak (standaard 09:00–17:00) of een vast tijdstip. |
| Actief | Uitvinken = de site wordt niet meer getest. De historie blijft bewaard. |

**Wijzigen:** via **Wijzigen** op de sitepagina. **Uitschakelen:** het vinkje **Actief** uitzetten; een uitgeschakelde site toont op de sitepagina een knop **Inschakelen**. **Verwijderen:** **Site verwijderen…** onderaan de wijzigpagina; na bevestiging verdwijnen de site, alle testresultaten en screenshots.

### Formuliercontrole

Na het toevoegen van een site, of als de formulier-URL verandert, opent de tool de pagina in een onzichtbare browser en kijkt welk formulier er staat. Er wordt dan **niets** ingevuld of verstuurd. Zelf opnieuw laten kijken: **Opnieuw controleren** op de sitepagina. Elke test werkt deze controle ook bij.

| Uitkomst | Betekenis |
|---|---|
| Gravity Forms gevonden | Het formulier wordt herkend en ingevuld. |
| Formulier herkend | Een ander formulier (bijv. Contact Form 7 of een eigen formulier) waarvan de tool **elk verplicht veld** zeker herkent: naam, e-mail, telefoon, bericht, onderwerp, bedrijf, toestemming of een keuzelijst. |
| … met aandachtspunten | Herkend, maar er is iets dat de test kan blokkeren (captcha, verplicht veld dat de tool niet kan invullen, meerdere pagina's). |
| Onbekend formulier | De tool herkent niet alle verplichte velden (of het is een extern formulier in een iframe). Hij vult **niets** in en gokt niet. |
| Geen formulier gevonden | Op deze URL staat geen contactformulier. Stel een afwijkende formulier-URL in. |
| Pagina niet bereikbaar | Bijv. 404, wachtwoord nodig, domein bestaat niet, geen antwoord binnen 30 seconden. |

Onder *Velden en spambeveiliging* op de sitepagina zie je elk veld en als wat de tool het herkent, plus een screenshot van de pagina. Zoek-, inlog- en nieuwsbriefformulieren (één veld) tellen niet als contactformulier.

### Testen

Een test vult het formulier echt in en verstuurt het. Dat gebeurt volgens de planning, of meteen met **Nu testen** op de sitepagina.

| Veld | Ingevulde waarde |
|---|---|
| Naam | `PDK Formtest` (of voornaam `PDK`, achternaam `Formtest`) |
| E-mail | `TEST_EMAIL` (standaard `pdk-formtest@example.com`) |
| Telefoon | `0000000000` |
| Bericht / onderwerp | `PDK-FORMTEST-2026-12-01-R17 — automatische test, niet beantwoorden` |

- De **testcode** bevat de datum en een volgnummer, zodat elke test uniek herkenbaar is.
- Verborgen velden (honeypots) blijven leeg; captcha's worden **niet** omzeild ("niet verstuurd: captcha").
- Een formulier wordt **maximaal één keer per dag** getest. Handmatige tests tellen mee; wie vaker op **Nu testen** drukt, krijgt eerst een bevestigingsvraag.
- Na het versturen kijkt de tool of er een bevestiging verschijnt (bedanktekst, Gravity Forms-bevestiging, doorverwijzing naar een bedankpagina) of een foutmelding.
- **Tweede poging:** weigert het formulier de inzending (bijv. "e-mailadres ongeldig") en is `TEST_EMAIL_FALLBACK` ingevuld, dan probeert de tool het één keer opnieuw met dat adres en dezelfde testcode. Bij een serverfout (HTTP 500 e.d.) niet: dan kan de eerste inzending toch zijn opgeslagen.

**Historie:** elke test staat op de sitepagina (laatste 10) en onder **Historie** in het menu (alle tests van 30 dagen). Per test is er een detailpagina met wat er in welk veld is ingevuld, de bevestiging of fout, en screenshots van vóór en na het versturen.

Bezoeken van de tool zijn in de serverlogs van een site herkenbaar aan `PDK-Formulier-bewaker` in de user-agent.

### Mailcontrole

Is de testmailbox ingesteld (`MAILBOX_*` in `.env`), dan controleert de tool na elke verstuurde test of de mail van het formulier ook echt aankomt:

1. Na het versturen krijgt de test de status **Wacht op mail**.
2. Elke minuut zoekt de tool in de testmailbox naar de **testcode** van die test (in onderwerp of tekst).
3. **Binnen 15 minuten gevonden** → *Geslaagd*; in de historie staat bijv. "Ontvangen na 1 min 20 s".
4. **Na 15 minuten niet gevonden** (of te laat binnengekomen) → *Mislukt* met oorzaak "geen mail ontvangen", en een melding.
5. Stond de tool even uit, dan kijkt hij bij de volgende start alsnog, met het echte tijdstip waarop de mail binnenkwam.
6. Is de testmailbox onbereikbaar, dan blijft de test wachten; lukt het binnen 15 minuten niet, dan wordt de test *Mislukt* met als oorzaak dat de mailbox niet gecontroleerd kon worden.

Hoe de testmail in de testmailbox komt (zonder dat de klant hem krijgt): zie [`docs/geen-vervuiling.md`](docs/geen-vervuiling.md), punt 1. De tool verandert niets in de mailbox: hij leest alleen.

Zonder testmailbox eindigt een verstuurde test op *Verstuurd* en staat bij Mail "—".

### Meldingen

Na elke test bepaalt de tool of er een melding nodig is:

| Melding | Wanneer |
|---|---|
| ❌ **Test mislukt** | Niet verstuurd, geweigerd, serverfout, pagina onbereikbaar, of geen mail binnen 15 minuten. Met site, formulier en oorzaak. |
| ⚠️ **Geen bevestiging gezien** | Verstuurd, maar geen bedanktekst of foutmelding op de pagina. |
| ✅ **Weer in orde** | De eerste geslaagde test na een probleem. |

Een gewone geslaagde test geeft geen melding.

Meldingen verschijnen altijd **links in het dashboard** (onder het menu, met het aantal ongelezen meldingen) en op de pagina **Meldingen**. Klik je op een melding, dan ga je naar de test en is de melding gelezen; **Alles gelezen** markeert alles in één keer.

Is `SLACK_WEBHOOK_URL` ingevuld, dan gaat elke melding ook naar Slack; zijn de SMTP-instellingen en `ALERT_EMAIL_TO` ingevuld, dan ook per mail. Lukt versturen niet (bijv. Slack of de mailserver is even onbereikbaar), dan probeert de tool het elke minuut opnieuw, maximaal 5 keer. Zo komt een melding ook bij een korte storing binnen 30 minuten aan. Op de pagina Meldingen zie je per melding of hij verstuurd is.

De link in een Slack-bericht of mail opent de test in het dashboard; die werkt alleen op de computer waar de tool draait.

## Planning en gemiste tests

Op de sitepagina staan drie knoppen:

| Knop | Wat het doet |
|---|---|
| **Planning** | De vaste planning instellen: hoe vaak (werkdagen, dagelijks, alleen handmatig) en wanneer (vast tijdstip of willekeurig binnen een tijdvak). |
| **Test inplannen** | Eén losse test op een dag en tijd die je kiest, los van de vaste planning. Werkt ook bij "alleen handmatig". Annuleren kan op de sitepagina. In de historie: *Ingepland*. |
| **Nu testen** | Meteen testen. In de historie: *Handmatig*. |

Onder de knoppen zie je de vaste planning, de volgende geplande test en een eventuele ingeplande losse test.

De planner kijkt elke minuut welke sites aan de beurt zijn.

- **Vast tijdstip:** de test draait op dat tijdstip.
- **Tijdvak:** de tool kiest per dag een willekeurige minuut binnen het tijdvak (bijv. tussen 09:00 en 17:00).
- **Werkdagen** = maandag t/m vrijdag; **dagelijks** = elke dag; **alleen handmatig** = geen planning.
- Is er die dag al getest (ook handmatig), of staat er die dag een losse test ingepland, dan schuift de vaste test door naar de volgende testdag. Een losse test inplannen op een dag waarop al getest is, vraagt eerst om bevestiging.

**Gemiste test:** de tool test alleen zolang de computer aanstaat en de tool draait. Stond de computer uit (of sliep hij) op het geplande moment, dan gebeurt dit:
1. Bij de volgende start (of bij het ontwaken) ziet de planner dat de test gemist is.
2. Is vandaag een testdag voor die site en is er vandaag nog niet getest, dan wordt de gemiste test **direct één keer ingehaald**. In de historie staat hij als *Gepland (ingehaald)*.
3. Is vandaag geen testdag (bijv. een gemiste vrijdagtest en je start in het weekend), dan wordt hij **niet** ingehaald; de volgende test wordt gewoon gepland.
4. Meerdere gemiste dagen worden niet allemaal ingehaald: het blijft bij één test, zodat de site niet overladen wordt.
5. Een gemiste **losse, ingeplande** test wordt altijd bij de volgende start ingehaald (je hebt hem zelf gekozen). In de historie: *Ingepland (ingehaald)*.

Gemiste dagen zie je in het overzicht als grijze staafjes.

## Verhuizen naar een server

De tool is gebouwd om later op een server te kunnen draaien, zodat hij ook test als je computer uit staat. Daarvoor is nodig:

| Onderwerp | Wat er moet gebeuren |
|---|---|
| **Server** | Een kleine Linux-server (VPS) of container met Node.js 24. Chromium heeft extra systeembibliotheken nodig: `npx playwright install --with-deps chromium`. Of gebruik het officiële Playwright-Docker-image. |
| **Altijd aan** | Laat de tool draaien als service (systemd of pm2), zodat hij herstart na een crash of reboot. Gemiste tests komen dan vrijwel niet meer voor. |
| **Toegang tot het dashboard** | Nu luistert het dashboard alleen op `127.0.0.1` en heeft het geen inlog, omdat het lokaal draait. Op een server moet er **inloggen** bij (bijv. achter een reverse proxy met wachtwoord/SSO, of via VPN/SSH-tunnel) én HTTPS. Het luisteradres moet dan instelbaar worden. |
| **Tijdzone** | Zet de server op `Europe/Amsterdam` (`TZ=Europe/Amsterdam`), anders kloppen de testmomenten niet. |
| **Instellingen** | Dezelfde instellingen als in `.env`, bij voorkeur als omgevingsvariabelen of via de secrets-functie van het platform. |
| **Database** | SQLite (één bestand in `DATA_DIR`) volstaat voor één server. Regel automatische back-ups van `DATA_DIR`. Pas bij meerdere servers is een databaseserver (bijv. PostgreSQL) nodig. |
| **IP-adres** | Testbezoeken komen dan van het server-IP. Firewalls of beveiligingsplugins van klantsites kunnen dat blokkeren; zet het IP zo nodig op een toegestane lijst. |
| **Bewaking** | Een server kan ook stilvallen. Laat de tool regelmatig een "ik leef nog"-signaal sturen (bijv. naar een uptime-dienst), zodat opvalt als de bewaker zelf niet meer werkt. |

## Problemen oplossen

| Probleem | Oplossing |
|---|---|
| `De poort is al in gebruik` | De tool draait al (bijv. via automatisch starten), of een ander programma gebruikt poort 3000. Stop de andere of zet een andere `PORT` in `.env`. |
| `De instellingen in .env kloppen niet` | De melding noemt de instelling. Pas die aan in `.env` en start opnieuw. |
| `Executable doesn't exist` (browser ontbreekt) | Voer `npx playwright install chromium` uit. |
| Test: "e-mailadres ongeldig" | De site keurt `example.com` af. Vul `TEST_EMAIL_FALLBACK` in met een echt eigen adres, of zet `TEST_EMAIL` op zo'n adres. |
| Test: "niet verstuurd: captcha" | De site heeft een captcha; die omzeilt de tool niet. Zie de open vraag over spambeveiliging in `docs/beslissingen.md`. |
| Wijziging in `.env` werkt niet | Instellingen worden alleen bij het starten gelezen: herstart de tool. |

**Bekend:** screenshots worden nog niet automatisch opgeruimd. Per test zijn het er twee van ongeveer 50–100 kB; de map `data/screenshots` groeit dus langzaam.

## Voor ontwikkelaars

| Commando | Wat het doet |
|---|---|
| `npm start` | Start de tool |
| `npm run dev` | Start de tool en herstart bij elke wijziging in de TypeScript-code |
| `npm run check` | Controleert de TypeScript-types |
| `npm test` | Draait de automatische tests (gebruikt een echte, onzichtbare browser) |

TypeScript wordt direct door Node 24 uitgevoerd; er is geen bouwstap. De databasestructuur wordt bij het opstarten automatisch bijgewerkt (`src/db/migrations.ts`).

| Map | Inhoud |
|---|---|
| `src/forms/` | Formulier herkennen, invullen en versturen (Playwright) |
| `src/runs/` | Testinzendingen: opslaan, uitvoeren, historie |
| `src/scheduler/` | Planner: testmomenten berekenen en tests starten |
| `src/sites/` | Sites: opslaan, invoer controleren |
| `src/web/` | Dashboard (Fastify + Eta-templates + CSS) |
| `tests/` | Automatische tests (Vitest) |

## Documentatie

| Bestand | Inhoud |
|---|---|
| [`docs/opdracht.md`](docs/opdracht.md) | De oorspronkelijke opdracht |
| [`docs/keuzes.md`](docs/keuzes.md) | Gebruikte tools, talen en libraries, met onderbouwing |
| [`docs/plan.md`](docs/plan.md) | Stappenplan en acceptatiecriteria |
| [`docs/beslissingen.md`](docs/beslissingen.md) | Afspraken en open vragen |
| [`docs/geen-vervuiling.md`](docs/geen-vervuiling.md) | Testinzendingen buiten het CRM en de mailbox van de klant houden (checklist per klantsite) |
| [`docs/testlog.md`](docs/testlog.md) | Resultaten van de testperiode |
