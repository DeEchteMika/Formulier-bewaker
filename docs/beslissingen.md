# Beslissingen en open vragen

Afspraken met de begeleider, de accountmanager en andere betrokkenen.

## Open vragen

| # | Vraag | Aan wie | Status |
|---|---|---|---|
| 1 | Hoe gaan we om met reCAPTCHA, honeypots en Akismet zonder de beveiliging van de site te verzwakken? | Begeleider | open |
| 2 | Welke testmailbox gebruiken we, en hoe krijgt de tool toegang (IMAP)? | Begeleider | open |
| 2b | Hoe komt de testmail in de testmailbox? Voorstel: per site een extra Gravity Forms-notificatie met voorwaarde "bericht bevat PDK-FORMTEST" → testmailbox, en de klantnotificatie met voorwaarde "bevat niet PDK-FORMTEST". Vraagt WordPress-toegang per klantsite. | Begeleider | open |
| 3 | Meldingen naar Slack, mail of allebei? Welk kanaal of adres? | Begeleider | open |
| 4 | Hoe filteren we testinzendingen zodat ze niet in het CRM of de mailbox van de klant komen? | Begeleider | uitgezocht, zie `docs/geen-vervuiling.md`: voorwaardelijke GF-notificaties en -koppelingen op `PDK-FORMTEST`, opruimen van inzendingen, uitzondering in Tag Manager. **Akkoord van begeleider nodig**, en de keuze of een PDK-plugin met geheime sleutel de voorkeur heeft |
| 4b | De opdracht noemt "3 lokale testsites". Is testen op 3 staging-sites (op de servers van PDK) akkoord? | Begeleider | open |
| 5 | Welke klantsites komen er na de testperiode in, en zijn de klanten geïnformeerd? | Accountmanager | open |

## Genomen beslissingen

| Datum | Beslissing | Met wie | Toelichting |
|---|---|---|---|
| 2026-12-01 | Project staat in `C:\Users\mikal\source\formulier-bewaker`, buiten OneDrive | — | Voorkomt sync-conflicten met de database en libraries |
| 2026-12-01 | TypeScript i.p.v. Python | — | Zie `docs/keuzes.md` |
| 2026-12-01 | Testen op staging-sites van PDK (met betaalde Gravity Forms-licentie) | — | Lijken het meest op klantsites; GF-notificaties zijn daar vrij aan te passen |
| 2026-12-01 | Vaste testgegevens: naam `PDK Formtest`, e-mail `pdk-formtest@example.com` (instelbaar via `TEST_EMAIL`), telefoon `0000000000`, bericht `PDK-FORMTEST-[datum]-R[nr] — automatische test, niet beantwoorden` | — | Herkenbaar als test, geen echte persoonsgegevens. `example.com` is gereserveerd voor tests, dus mail komt nooit bij een echt persoon (niet `@gmail.com`: kan van een onbekende zijn) |
| 2026-12-01 | Testcode krijgt een volgnummer: `PDK-FORMTEST-2026-12-01-R17` | — | Met alleen de datum hebben alle sites op één dag dezelfde code; dan is in de testmailbox niet te zien welke mail bij welke site hoort |
| 2026-12-01 | Naast Gravity Forms worden ook andere formulieren ingevuld, maar **alleen als de tool elk verplicht veld zeker herkent** (via veldtype, autocomplete en label). Anders: duidelijke melding, niets versturen | — | Gebruiker wil o.a. het eigen formulier op de stagiair-site testen. Past bij de opdracht: niet gokken bij een onbekend formulier |
| 2026-12-01 | Captcha (reCAPTCHA v2, hCaptcha, Turnstile) wordt niet omzeild: test meldt "niet verstuurd: captcha" | — | Beveiliging van de site niet verzwakken; oplossing nog afstemmen met begeleider (vraag 1) |
| 2026-12-01 | Handmatige test ("Nu testen") telt mee voor max. 1 test per dag; een tweede test op dezelfde dag vraagt om bevestiging | — | Belasting van site en ontvanger beperken, maar handmatig opnieuw testen blijft mogelijk |
| 2026-12-01 | Frequentie "Alleen handmatig" toegevoegd (geen planning) | — | Voor sites die je alleen af en toe wilt testen |
| 2026-12-01 | Weigert een formulier de inzending (validatiefout), dan één tweede poging met reserve-adres `TEST_EMAIL_FALLBACK` (nog leeg: het Gmail-account is nog niet aangemaakt, dus de tweede poging staat uit). Niet bij een serverfout | — | Gravity Forms op de stagiair-site keurde `pdk-formtest@example.com` af als ongeldig. Bij een serverfout kan de inzending toch zijn opgeslagen; opnieuw proberen zou een dubbele lead geven |
