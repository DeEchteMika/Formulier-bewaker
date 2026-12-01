# Formulier-bewaker: gebruikte tools, talen en libraries

Dit document beschrijft welke tools, talen en libraries de Formulier-bewaker gebruikt en waarom.
Het is het enige document met deze keuzes en is bedoeld om door te sturen.

- **Status:** concept (stap 1 nog niet afgerond)
- **Laatst bijgewerkt:** 2026-12-01

---

## Overzicht

| Onderdeel | Keuze | Waarom (kort) |
|---|---|---|
| Programmeertaal | _nog te bepalen_ | |
| Formulier invullen en versturen | _nog te bepalen_ | |
| Planning van tests | _nog te bepalen_ | |
| Opslag van sites en resultaten | _nog te bepalen_ | |
| Webinterface en overzicht | _nog te bepalen_ | |
| Mailbox controleren | _nog te bepalen_ | |
| Meldingen (Slack / mail) | _nog te bepalen_ | |
| Inloggegevens buiten de code | _nog te bepalen_ | |
| Lokale testsites | _nog te bepalen_ | |

---

## Onderbouwing per onderdeel

Per onderdeel: wat het moet kunnen, wat er gekozen is, waarom, en welke alternatieven zijn afgewogen.

### 1. Programmeertaal

- **Moet kunnen:**
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

### 2. Formulier invullen en versturen

- **Moet kunnen:** pagina openen (ook als het formulier via JavaScript laadt), Gravity Forms herkennen, velden invullen, versturen en het resultaat op de pagina lezen. Bij een onbekend formulier een duidelijke melding geven.
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

### 3. Planning van tests

- **Moet kunnen:** per site een vast tijdstip of een willekeurig moment binnen een tijdvak, dagelijks of alleen op werkdagen. Maximaal één test per formulier per dag. Gemiste tests inhalen na het opstarten.
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

### 4. Opslag van sites en resultaten

- **Moet kunnen:** sites, instellingen en testresultaten bewaren (minimaal 30 dagen historie), zonder aparte databaseserver.
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

### 5. Webinterface en overzicht

- **Moet kunnen:** sites toevoegen, wijzigen en uitschakelen zonder code aan te passen. Per site de laatste status en de historie van 30 dagen tonen.
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

### 6. Mailbox controleren

- **Moet kunnen:** in een testmailbox nagaan of de mail met de testcode binnen 15 minuten is aangekomen.
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

### 7. Meldingen

- **Moet kunnen:** bij een mislukte test binnen 30 minuten een melding sturen met de site, het formulier en de oorzaak.
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

### 8. Inloggegevens en API-sleutels

- **Moet kunnen:** wachtwoorden en sleutels buiten de code houden.
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

### 9. Lokale testsites

- **Moet kunnen:** 3 WordPress-sites met Gravity Forms waarop de tool 5 werkdagen getest wordt.
- **Keuze:**
- **Waarom:**
- **Afgewogen alternatieven:**

---

## Overige tools

Hulpmiddelen tijdens de ontwikkeling (versiebeheer, editor, AI-assistent, enz.).

| Tool | Waarvoor |
|---|---|
| Git | Versiebeheer |
| Claude Code | Hulp bij onderzoek, ontwerp en code schrijven |

---

## Wijzigingen in keuzes

Als een keuze later verandert, staat hier wat er veranderde en waarom.

| Datum | Wijziging | Reden |
|---|---|---|
| | | |
