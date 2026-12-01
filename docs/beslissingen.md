# Beslissingen en open vragen

Afspraken met de begeleider, de accountmanager en andere betrokkenen.

## Open vragen

| # | Vraag | Aan wie | Status |
|---|---|---|---|
| 1 | Hoe gaan we om met reCAPTCHA, honeypots en Akismet zonder de beveiliging van de site te verzwakken? | Begeleider | open |
| 2 | Welke testmailbox gebruiken we, en hoe krijgt de tool toegang (IMAP)? | Begeleider | open |
| 2b | Hoe komt de testmail in de testmailbox? Voorstel: per site een extra Gravity Forms-notificatie met voorwaarde "bericht bevat PDK-FORMTEST" → testmailbox, en de klantnotificatie met voorwaarde "bevat niet PDK-FORMTEST". Vraagt WordPress-toegang per klantsite. | Begeleider | open |
| 3 | Meldingen naar Slack, mail of allebei? Welk kanaal of adres? | Begeleider | open |
| 4 | Hoe filteren we testinzendingen zodat ze niet in het CRM of de mailbox van de klant komen? | Begeleider | open |
| 4b | De opdracht noemt "3 lokale testsites". Is testen op 3 staging-sites (op de servers van PDK) akkoord? | Begeleider | open |
| 5 | Welke klantsites komen er na de testperiode in, en zijn de klanten geïnformeerd? | Accountmanager | open |

## Genomen beslissingen

| Datum | Beslissing | Met wie | Toelichting |
|---|---|---|---|
| 2026-12-01 | Project staat in `C:\Users\mikal\source\formulier-bewaker`, buiten OneDrive | — | Voorkomt sync-conflicten met de database en libraries |
| 2026-12-01 | TypeScript i.p.v. Python | — | Zie `docs/keuzes.md` |
| 2026-12-01 | Testen op staging-sites van PDK (met betaalde Gravity Forms-licentie) | — | Lijken het meest op klantsites; GF-notificaties zijn daar vrij aan te passen |
| 2026-12-01 | Vaste testgegevens: naam `PDK Formtest`, e-mail = testmailbox, telefoon `0000000000`, bericht `PDK-FORMTEST-[datum] — automatische test, niet beantwoorden` | — | Herkenbaar als test, geen echte persoonsgegevens |
