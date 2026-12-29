# Familieagenda op het scherm

WattF zet onder het advies wat er zo op de agenda staat, zoals *Om 14:30: Kapper Robin.* Regent of sneeuwt het dan onderweg, dan zegt de vertrektip dat erbij. Je iPhone brengt de afspraken elke dag naar WattF, met de app **Opdrachten** van Apple. Dat gaat over je eigen wifi, niet via internet.

- Een afspraak staat er vanaf twee uur van tevoren tot hij begint, hooguit twee tegelijk.
- WattF krijgt alleen het tijdstip en de titel. Geen plaats, notities of deelnemers.
- Afspraken die de hele dag duren slaat WattF over, en ook een afspraak die precies om middernacht begint.
- In de voorbeeldwoning zijn de mensen en afspraken verzonnen.

## Koppelen

Je hebt je iPhone nodig, op je eigen wifi, met WattF open in Safari. WattF moet draaien.

**In WattF**

1. Open **Instellingen**, zoek **Agenda van je iPhone** en tik op **Koppel**.
2. Tik op **Kopieer**. Je ziet het adres alleen nu.

**In Opdrachten**

3. Maak een nieuwe opdracht en voeg **Zoek Agenda-activiteiten** toe. Voeg twee filters toe: *Agenda* is jullie familieagenda, en *Begindatum* **ligt in de volgende** 7 **dagen**. Zet *Limiet* uit.
4. Voeg **Haal inhoud van URL op** toe en plak het hele adres, met `/api/agenda/` en de sleutel erachter. Klap de taak open, kies de methode **POST** en als hoofdtekst **JSON**.
5. Voeg twee tekstvelden toe, met kleine letters:

   | Naam | Waarde |
   |---|---|
   | `tijden` | De gevonden agenda-activiteiten. Tik erop, kies *Begindatum*, dan de notatie *ISO 8601* en zet de tijd erbij aan |
   | `titels` | De gevonden agenda-activiteiten. Tik erop en kies *Titel* |

6. Start de opdracht één keer. Sta toegang toe tot je agenda en je lokale netwerk, en kies **Sta altijd toe**. Onderaan staat hoeveel afspraken WattF kreeg, of wat er mis is.
7. Laat hem elke dag lopen, op een tijd dat je thuis bent. Tot en met iOS 26 maak je onder **Automatisering** een *Tijdstip* en kies je **Voer direct uit**. In iOS 27 open je de opdracht die je net maakte en voeg je daar **Automatisering**, *Tijdstip* toe. Typ het niet in het zoekveld van het overzicht, want dan maakt Opdrachten een nieuwe opdracht.

De namen in Opdrachten kunnen per iOS-versie iets anders zijn.

## Als er iets niet klopt

| Wat WattF zegt | Wat je doet |
|---|---|
| De tijden staan niet in ISO 8601 | Zet bij `tijden` de notatie op ISO 8601, met de tijd erbij |
| Het aantal tijden en titels verschilt | Kijk of er een afspraak zonder titel in je agenda staat. WattF gebruikt dan niets, want een verkeerde titel bij een tijd is erger dan geen |
| De velden horen er allebei in te staan | Kijk of ze precies `tijden` en `titels` heten |
| Bestaat niet | Het adres is niet compleet. Koppel opnieuw en plak het hele adres |
| 0 afspraken | Kijk of bij het filter *ligt in de volgende*, 7 en *dagen* staat, en of je de goede agenda koos |
| Te veel afspraken | Kijk of het filter op 7 dagen staat |
| Dit adres werkt niet meer | Koppel opnieuw en plak het nieuwe adres |

Na een mislukte poging blijft de vorige lijst staan.

## Als de iPhone een dag niets stuurt

Je iPhone was dan niet thuis, of WattF draaide niet. WattF gaat verder met de dagen die al binnen zijn. Een wijziging van na het sturen ziet WattF pas bij de volgende keer. Je kunt de opdracht altijd zelf nog een keer starten, of er een tweede tijdstip bij zetten.

- Is de lijst ouder dan 26 uur, dan staat bij de afspraak van wanneer hij is, zoals *Agenda van maandag*.
- Is hij ouder dan 7 dagen, dan staat er dat je agenda niet is bijgewerkt. Een lege balk zou lijken op een vrije dag.
- Bij Instellingen staat altijd wanneer de lijst binnenkwam.

## Wat het adres kan

In het adres zit een sleutel. Daarmee kan iemand op je wifi alleen een nieuwe lijst afspraken brengen. Niets lezen, niets bedienen, geen instellingen veranderen. WattF bewaart er alleen een afdruk van. Tik je op **Ontkoppel**, dan werkt het adres niet meer en wist WattF alle afspraken.

- Het adres en de afspraken gaan onversleuteld over je wifi, net als de rest van WattF.
- De afspraken staan in `data/meter/agenda.json` op je eigen computer. Voorbije afspraken wist WattF.
- Het scherm is te zien voor iedereen in huis. Gevoelige afspraken horen in een andere agenda.
- Verhuist WattF naar een andere computer, zoals een Raspberry Pi, dan verandert het begin van het adres. Neem de map `data` mee en pas dat begin aan in de opdracht.

## Nog niet geprobeerd

Met een echte iPhone is één proefafspraak aangekomen. De rest is getest met verzonnen afspraken die een computer stuurde. Dit moet nog blijken:

- of de opdracht elke dag vanzelf loopt op het gekozen tijdstip;
- of Opdrachten bij meer afspraken elke afspraak op een eigen regel zet, waar WattF van uitgaat;
- of de agenda gelezen wordt terwijl de iPhone vergrendeld is. Een automatisering op tijdstip loopt [volgens een handleiding](https://calpaper.app/guides/shortcuts-automation-not-running/) ook dan, maar die gaat niet over agenda's;
- hoe vaak de iPhone om toestemming vraagt.

Dat Opdrachten gegevens kan sturen met POST en JSON staat [bij Apple](https://support.apple.com/guide/shortcuts/apd58d46713f/ios). Naar een gewoon `http`-adres in huis werkt het [volgens een handleiding voor lampen](https://meowscript.com/guides/wled-iphone-shortcuts-siri/). Een opdracht laten maken door hem te beschrijven kan in iOS 27, maar [niet in het Nederlands](https://support.apple.com/en-us/149045).

## Waarom niet anders

| Andere manier | Waarom niet |
|---|---|
| Een Mac haalt de agenda op | De Mac moet dan open zijn. De iPhone gaat toch al mee, en werkt straks ook met een Raspberry Pi |
| Agenda rechtstreeks lezen op de Mac | [macOS kent geen toegang voor alleen lezen](https://developer.apple.com/documentation/eventkit/accessing-the-event-store). Wie wil lezen, mag ook wijzigen en wissen, in alle agenda's |
| Inloggen bij iCloud met een app-wachtwoord | [Apple](https://support.apple.com/102654) noemt geen beperking tot alleen lezen of alleen de agenda. WattF zou een wachtwoord moeten bewaren |
| Openbare agenda met een link | [Iedereen met de link](https://www.iculture.nl/tips/agenda-delen-iphone-ipad-mac/) kan alles lezen |
