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

_Volgt._

## Instellingen

Inloggegevens en API-sleutels staan in een `.env`-bestand dat niet in versiebeheer zit. Kopieer `.env.example` naar `.env` en vul de waarden in; in `.env.example` staat per instelling wat hij doet. Een lege regel gebruikt de standaardwaarde.

Bij het opstarten controleert de tool alle instellingen. Klopt er iets niet, dan stopt hij met een melding welke instelling fout is.

## Gemiste tests

_Volgt: wat er gebeurt als de computer uit stond op het moment van een geplande test._

## Verhuizen naar een server

_Volgt: wat er nodig is om de tool later op een server te laten draaien._
