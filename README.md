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

Vul daarna `.env` in (zie [Instellingen](#instellingen)) en start de tool:

```bash
npm start
```

_De installatie wordt aangevuld zodra de browser (Playwright) en de webinterface erbij komen._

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
| Frequentie | Alleen werkdagen (standaard) of dagelijks. Nooit vaker dan één keer per dag. |
| Actief | Uitvinken = de site wordt niet meer getest. De historie blijft bewaard. |

**Wijzigen of uitschakelen:** via **Wijzigen** of **Uitschakelen** in het overzicht.

## Instellingen

Inloggegevens en API-sleutels staan in een `.env`-bestand dat niet in versiebeheer zit. Kopieer `.env.example` naar `.env` en vul de waarden in; in `.env.example` staat per instelling wat hij doet. Een lege regel gebruikt de standaardwaarde.

Bij het opstarten controleert de tool alle instellingen. Klopt er iets niet, dan stopt hij met een melding welke instelling fout is.

## Gemiste tests

_Volgt: wat er gebeurt als de computer uit stond op het moment van een geplande test._

## Verhuizen naar een server

_Volgt: wat er nodig is om de tool later op een server te laten draaien._
