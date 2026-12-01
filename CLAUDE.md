# Formulier-bewaker: context voor Claude

Lokale tool die contactformulieren op klantsites test (zie `docs/opdracht.md`).

## Belangrijk

- **De tool doet het werk, niet Claude.** Claude controleert sites niet handmatig. Formulieren zoeken, invullen, versturen en het resultaat tonen doet de tool zelf; het resultaat moet zichtbaar zijn op een plek die de gebruiker kan bekijken (overzichtspagina / meldingen).

## Techniek

- TypeScript op Node 24, direct uitgevoerd (geen bouwstap). Imports met `.ts`-extensie. Geen `enum`/`namespace` (erasableSyntaxOnly).
- Code (namen van variabelen, functies, tabellen) in het Engels; commentaar, foutmeldingen en interface in het Nederlands.
- Commando's: `npm start`, `npm run dev`, `npm run check` (types), `npm test` (Vitest).
- Playwright-code die in de browser draait (`page.evaluate`) staat in `src/forms/analyze-page.ts` en mag niets van buiten de functie gebruiken.
- Database: SQLite in `data/` (niet in git). Structuur wijzigen = nieuwe migratie onderaan `src/db/migrations.ts`, bestaande nooit aanpassen.

## Werkwijze

- Volg de opdracht en de volgorde van `docs/plan.md`; gooi de volgorde niet om. Per stap: aanpak voorstellen → gebruiker keurt goed → bouwen → gebruiker test. Werk daarna de status in het plan bij.
- Elke keuze voor een taal, tool of library komt met onderbouwing in `docs/keuzes.md`. Dat is het enige bestand met deze keuzes, en het wordt doorgestuurd. Houd het compleet en leesbaar voor buitenstaanders. Een gewijzigde keuze komt in de tabel "Wijzigingen in keuzes".
- Afspraken en open vragen staan in `docs/beslissingen.md`.
- Communiceer in het Nederlands.
- Geen wachtwoorden of API-sleutels in de code: alleen in `.env` (niet in git), met een voorbeeld in `.env.example`.
- Claude mag committen, maar **zonder** `Co-Authored-By`-regel of andere Claude-attributie. Commitberichten in het Nederlands. Pushen alleen op verzoek.
