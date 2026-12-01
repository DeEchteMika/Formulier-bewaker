# Formulier-bewaker: context voor Claude

Lokale tool die contactformulieren op klantsites test (zie `docs/opdracht.md`).

## Werkwijze

- We werken stap voor stap volgens `docs/plan.md`. Begin een nieuwe stap pas na akkoord van de gebruiker en werk de status in het plan bij.
- Elke keuze voor een taal, tool of library komt met onderbouwing in `docs/keuzes.md`. Dat is het enige bestand met deze keuzes, en het wordt doorgestuurd. Houd het compleet en leesbaar voor buitenstaanders. Een gewijzigde keuze komt in de tabel "Wijzigingen in keuzes".
- Afspraken en open vragen staan in `docs/beslissingen.md`.
- Communiceer in het Nederlands.
- Geen wachtwoorden of API-sleutels in de code: alleen in `.env` (niet in git), met een voorbeeld in `.env.example`.
- Claude mag committen, maar **zonder** `Co-Authored-By`-regel of andere Claude-attributie. Commitberichten in het Nederlands. Pushen alleen op verzoek.
