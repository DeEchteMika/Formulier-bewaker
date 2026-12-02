# Plan

We werken stap voor stap. Een stap is pas klaar als de gebruiker akkoord geeft.

Status: ⬜ open · 🔄 bezig · ✅ klaar

| # | Stap | Status |
|---|---|---|
| 0 | Projectmap en documentatiestructuur | ✅ |
| 1 | Keuzes maken en onderbouwen (`docs/keuzes.md`) | ✅ |
| 2 | Testomgeving: 3 staging-sites met Gravity Forms + testmailbox | 🔄 |
| 3 | Basis: projectopzet, opslag, instellingen via `.env` | ✅ |
| 4 | Interface: sites toevoegen, wijzigen, uitschakelen | ✅ |
| 5 | Formulier vinden: standaard `/contact/`, afwijkende URL, Gravity Forms herkennen, duidelijke melding bij onbekend formulier | ✅ |
| 4b | Aanvulling: site verwijderen (met bevestiging) en frequentie "alleen handmatig" | ✅ |
| 6 | Formulier invullen en versturen met testgegevens en testcode (Gravity Forms + herkende andere formulieren), knop "Nu testen" (telt mee voor max. 1 per dag), historie op sitepagina, detailpagina per test en pagina "Historie" | ✅ |
| 6b | Interface overzichtelijker: dashboard toont laatste test, sitepagina met één hoofdknop, details uitklapbaar, historie compacter | ✅ |
| 6c | Tweede poging met reserve-adres bij een geweigerde inzending | ✅ gebouwd; staat uit tot er een eigen reserve-adres in `.env` staat |
| 7 | Mailbox controleren (binnen 15 minuten); kolom "mail ontvangen" in de historie | 🔄 gebouwd (IMAP), getest met nagebootste mailbox; inloggen op forms@pdk.nl werkt, maar dat adres ontvangt geen mail → wacht op een echte testmailbox. Pagina toont nu wanneer de mailbox voor het laatst is gecontroleerd |
| 8 | Planner: vast tijdstip of tijdvak, frequentie, max. 1 test per dag, gemiste tests inhalen | ✅ |
| 8b | Knoppen "Planning" (vaste planning instellen) en "Test inplannen" (één losse test op een gekozen moment) | ✅ |
| 9 | Meldingen in het dashboard (linkerbalk + pagina Meldingen) en via Slack en/of mail, met nieuwe pogingen bij storing | ✅ mail getest (melding "Test mislukt" binnen een paar minuten ontvangen); Slack gebouwd maar niet ingesteld |
| 10 | Overzichtspagina (dashboard): zijbalk, samenvatting, per site laatste status + 30-dagenhistorie (staafje per dag) | ✅ |
| 11 | Klantkant: testinzendingen filteren (CRM/mailbox) en spambeveiliging (afstemmen met begeleider) | 🔄 filteren uitgezocht (`docs/geen-vervuiling.md`), wacht op begeleider; spambeveiliging open |
| 12 | README afmaken en installatie testen op een andere computer | 🔄 README af; schone installatie (verse clone) getest op deze computer; nog testen op een echte andere computer |
| 13 | Testperiode: 5 werkdagen foutloos op 3 testsites (`docs/testlog.md`) | ⬜ |
| 14 | Klantsites toevoegen na afstemming met de accountmanager | ⬜ |

## Acceptatiecriteria (afvinken)

- [x] Sites zijn toe te voegen, te wijzigen en uit te schakelen via een interface, zonder de code aan te passen.
- [x] Bij een nieuwe site zoekt de tool automatisch op `/contact/` en meldt hij duidelijk als hij daar niets vindt.
- [x] Een afwijkende formulier-URL is per site in te stellen.
- [x] Testtijdstip en frequentie zijn per site instelbaar, inclusief een willekeurig moment binnen een tijdvak.
- [x] Een mislukte test leidt binnen 30 minuten tot een melding met de site, het formulier en de oorzaak.
- [x] Een overzichtspagina toont per site de laatste status en de historie van de afgelopen 30 dagen.
- [x] Testinzendingen zijn altijd herkenbaar als test en bevatten geen echte persoonsgegevens.
- [x] Inloggegevens en API-sleutels staan niet in de code.
- [ ] De tool draait volledig lokaal en is met de README op een andere computer te installeren.
- [ ] De tool werkt minimaal 5 werkdagen foutloos op 3 lokale testsites voordat er klantsites worden toegevoegd.
