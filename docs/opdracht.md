# Opdracht: Formulier-bewaker bouwen

_Lokale tool die contactformulieren op klantsites test. Overgenomen uit `OneDrive\Documents\pdk\Formulier-bewaker.txt`._

Een kapot contactformulier valt meestal pas op wanneer een klant zich afvraagt waarom er al weken geen aanvragen binnenkomen. Ontwikkel lokaal een tool die automatisch een testinzending verstuurt via de contactformulieren van klantsites en controleert of de mail aankomt. Lukt het verzenden niet of komt de mail niet aan, dan volgt er direct een melding.

Je zoekt zelf uit welke tools, talen en libraries je hiervoor nodig hebt. Je onderbouwt die keuzes voordat je gaat bouwen.

## Werking in het kort

- Wij voegen via een eenvoudige interface zelf een site toe. Een domeinnaam invullen is genoeg.
- De tool zoekt standaard op `[domein]/contact/` naar een formulier. Staat het formulier ergens anders, dan kan per site een andere URL worden opgegeven.
- Per site is in te stellen wanneer er getest wordt: een vast tijdstip of een willekeurig moment binnen een tijdvak, bijvoorbeeld tussen 09:00 en 17:00. Ook de frequentie is instelbaar, zoals dagelijks of alleen op werkdagen.
- De tool vult het formulier in met vaste testgegevens en een herkenbare code, bijvoorbeeld "PDK-FORMTEST-[datum]", en verstuurt het.
- De tool controleert in een testmailbox of de mail binnen 15 minuten is aangekomen.
- Het resultaat wordt opgeslagen en is zichtbaar in een overzicht. Bij een fout gaat er een melding naar Slack of per mail.

## Aandachtspunten

- **Lokaal draaien.** De tool test alleen zolang de computer aanstaat. Beschrijf in de README wat er gebeurt met een gemiste test, bijvoorbeeld dat hij wordt ingehaald bij de volgende start, en wat er nodig zou zijn om de tool later naar een server te verhuizen.
- **Formulieren herkennen.** Niet elk formulier is hetzelfde. Zorg dat de tool in elk geval Gravity Forms-formulieren betrouwbaar herkent en invult, en dat hij bij een onbekend formulier een duidelijke melding geeft in plaats van te gokken.
- **Geen vervuiling bij de klant.** Testinzendingen mogen niet als leads in het CRM of de mailbox van de klant terechtkomen. Zoek uit hoe je ze filtert op de testcode.
- **Spambeveiliging.** reCAPTCHA, honeypots en Akismet kunnen de test blokkeren. Overleg met je begeleider hoe je dit oplost zonder de beveiliging van de site te verzwakken.
- **Klanten informeren.** Stem met de accountmanager af voordat je een klantsite toevoegt.
- **Belasting.** Maximaal één test per formulier per dag.

## Acceptatiecriteria

- Sites zijn toe te voegen, te wijzigen en uit te schakelen via een interface, zonder de code aan te passen.
- Bij een nieuwe site zoekt de tool automatisch op `/contact/` naar een formulier en meldt hij duidelijk als hij daar niets vindt.
- Een afwijkende formulier-URL is per site in te stellen.
- Testtijdstip en frequentie zijn per site instelbaar, inclusief een willekeurig moment binnen een tijdvak.
- Een mislukte test leidt binnen 30 minuten tot een melding met de site, het formulier en de oorzaak.
- Een overzichtspagina toont per site de laatste status en de historie van de afgelopen 30 dagen.
- Testinzendingen zijn altijd herkenbaar als test en bevatten geen echte persoonsgegevens.
- Inloggegevens en API-sleutels staan niet in de code.
- De tool draait volledig lokaal en is met de README op een andere computer te installeren.
- De tool werkt minimaal 5 werkdagen foutloos op 3 lokale testsites voordat er klantsites worden toegevoegd.
