# Formulier-bewaker

Lokale tool die automatisch testinzendingen verstuurt via de contactformulieren van klantsites en controleert of de mail aankomt. Gaat er iets mis, dan volgt er een melding via Slack of mail.

> In ontwikkeling. Zie [`docs/plan.md`](docs/plan.md) voor de voortgang.

## Documentatie

| Bestand | Inhoud |
|---|---|
| [`docs/opdracht.md`](docs/opdracht.md) | De oorspronkelijke opdracht |
| [`docs/keuzes.md`](docs/keuzes.md) | Gebruikte tools, talen en libraries, met onderbouwing |
| [`docs/plan.md`](docs/plan.md) | Stappenplan en acceptatiecriteria |
| [`docs/beslissingen.md`](docs/beslissingen.md) | Afspraken en open vragen |
| [`docs/testlog.md`](docs/testlog.md) | Resultaten van de testperiode |

## Installatie

**Nodig:** [Node.js 24 (LTS)](https://nodejs.org/) en Git.

```bash
git clone https://github.com/DeEchteMika/Formulier-bewaker.git
cd Formulier-bewaker
npm install
cp .env.example .env   # Windows (PowerShell): Copy-Item .env.example .env
```

`npm install` haalt ook de onzichtbare Chrome-browser op waarmee de tool formulieren opent (± 200 MB, eenmalig).

Vul daarna `.env` in (zie [Instellingen](#instellingen)) en start de tool:

```bash
npm start
```

## Voor ontwikkelaars

| Commando | Wat het doet |
|---|---|
| `npm start` | Start de tool |
| `npm run dev` | Start de tool en herstart bij elke wijziging in de code |
| `npm run check` | Controleert de TypeScript-types |
| `npm test` | Draait de automatische tests |

## Gebruik

Start de tool met `npm start` en open **http://localhost:3000** in je browser. Het dashboard is alleen vanaf deze computer te bereiken.

**Site toevoegen:** klik op **+ Site toevoegen** en vul de domeinnaam in. Dat is genoeg: de tool zoekt standaard op `[domein]/contact/`. Optioneel:

| Instelling | Uitleg |
|---|---|
| Afwijkende formulier-URL | Als het formulier niet op `/contact/` staat. Een volledige URL of een pad (`/offerte/`). |
| Testmoment | Een willekeurig moment binnen een tijdvak (standaard 09:00–17:00) of een vast tijdstip. |
| Frequentie | Alleen werkdagen (standaard), dagelijks, of alleen handmatig (geen planning). Nooit vaker dan één keer per dag. |
| Actief | Uitvinken = de site wordt niet meer getest. De historie blijft bewaard. |

**Overzicht:** bovenaan staat hoeveel actieve sites er zijn en bij hoeveel de laatste test gelukt of mislukt is. De tabel toont per site de laatste test, de **afgelopen 30 dagen** (één staafje per dag: groen = gelukt, oranje = twijfel, rood = mislukt, grijs = geen test; beweeg erover voor de datum) en de planning. Sites met een probleem staan bovenaan. Klik op een rij voor de sitepagina.

**Wijzigen of uitschakelen:** via **Wijzigen** op de sitepagina; uitschakelen = het vinkje **Actief** uitzetten. Een uitgeschakelde site toont op de sitepagina een knop **Inschakelen**.

**Verwijderen:** via **Site verwijderen…** onderaan de wijzigpagina. Na bevestiging verdwijnen de site, alle testresultaten en screenshots. Wil je de historie bewaren, schakel de site dan uit.

### Formuliercontrole

Na het toevoegen van een site, of als de formulier-URL verandert, opent de tool de pagina in een onzichtbare browser en kijkt wat er staat. Zelf opnieuw laten controleren kan met **Opnieuw controleren** op de sitepagina. Elke test werkt deze controle ook bij, zodat hij nooit verouderd is.

| Uitkomst | Betekenis |
|---|---|
| Gravity Forms gevonden | Het formulier wordt herkend; de sitepagina toont de velden en of de tool ze kan invullen. |
| Gravity Forms, met aandachtspunten | Herkend, maar er is iets dat de test kan blokkeren (captcha, verplicht veld dat de tool niet kan invullen, meerdere pagina's). |
| Onbekend formulier | Er staat een formulier, maar geen Gravity Forms. De tool vult het **niet** in en gokt niet. |
| Geen formulier gevonden | Op deze URL staat geen contactformulier. Stel een afwijkende formulier-URL in. |
| Pagina niet bereikbaar | Bijv. 404, wachtwoord nodig, domein bestaat niet, geen antwoord binnen 30 seconden. |

De sitepagina toont ook de gevonden spambeveiliging en een **screenshot** van wat de tool zag. Zoek-, inlog- en nieuwsbriefformulieren (één veld) tellen niet als contactformulier.

Naast Gravity Forms herkent de tool ook andere formulieren (bijv. Contact Form 7 of een eigen formulier) als hij **elk verplicht veld zeker herkent**: naam, e-mail, telefoon, bericht, onderwerp, bedrijf, toestemming of een keuzelijst. Staat er een verplicht veld dat hij niet kent, dan meldt hij dat en vult hij niets in.

### Testen

**Nu testen** op de sitepagina vult het formulier echt in en verstuurt het:

| Veld | Ingevulde waarde |
|---|---|
| Naam | `PDK Formtest` |
| E-mail | `TEST_EMAIL` uit `.env` (standaard `pdk-formtest@example.com`) |
| Telefoon | `0000000000` |
| Bericht / onderwerp | `PDK-FORMTEST-2026-12-01-R17 — automatische test, niet beantwoorden` |

De testcode bevat de datum en een volgnummer, zodat elke test uniek herkenbaar is. Verborgen velden (honeypots) blijven leeg; captcha's worden niet omzeild. Een formulier wordt maximaal één keer per dag getest: wie vaker op **Nu testen** drukt, krijgt eerst een bevestigingsvraag.

Na het versturen kijkt de tool of er een bevestiging verschijnt (bedanktekst, Gravity Forms-bevestiging of een doorverwijzing naar een bedankpagina) of een foutmelding.

**Tweede poging:** sommige sites keuren `@example.com` af ("e-mailadres ongeldig"), omdat ze controleren of het domein mail kan ontvangen. Weigert het formulier de inzending, dan laadt de tool de pagina opnieuw en probeert hij het één keer met `TEST_EMAIL_FALLBACK` (zelfde testcode, telt niet als extra test). Bij een serverfout (HTTP 500 e.d.) probeert hij het niet opnieuw: de eerste inzending kan dan toch zijn opgeslagen. `TEST_EMAIL_FALLBACK` moet een echt adres van PDK of jezelf zijn, want het formulier kan er een bevestigingsmail naartoe sturen.

**Historie:** elke test staat op de sitepagina (30 dagen) en onder **Historie** in het menu (alle sites). Per test is er een detailpagina met wat er in welk veld is ingevuld, de bevestiging of fout, en screenshots van vóór en na het versturen.

Bezoeken van de tool zijn in de serverlogs van een site herkenbaar aan `PDK-Formulier-bewaker` in de user-agent.

## Instellingen

Inloggegevens en API-sleutels staan in een `.env`-bestand dat niet in versiebeheer zit. Kopieer `.env.example` naar `.env` en vul de waarden in; in `.env.example` staat per instelling wat hij doet. Een lege regel gebruikt de standaardwaarde.

Bij het opstarten controleert de tool alle instellingen. Klopt er iets niet, dan stopt hij met een melding welke instelling fout is.

## Gemiste tests

_Volgt: wat er gebeurt als de computer uit stond op het moment van een geplande test._

## Verhuizen naar een server

_Volgt: wat er nodig is om de tool later op een server te laten draaien._
