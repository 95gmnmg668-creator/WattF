# Familieagenda op het scherm

WattF kan onder het advies zeggen wat er zo op de agenda staat, zoals *Robin, je moet om 14:30 naar de kapper.* Nu werkt dat alleen in de voorbeeldwoning, met verzonnen mensen en afspraken. Er is nog geen echte agenda gekoppeld.

- Een afspraak staat er vanaf twee uur van tevoren tot hij begint, hooguit twee tegelijk.
- WattF kijkt alleen naar het tijdstip en de titel.
- Staat er één bekende naam in de titel en kent WattF de plek, dan wordt het een zin. Anders herhaalt hij de titel, zonder te gokken.

## Voorstel voor Apple Agenda

Laat **Opdrachten** op de Mac de afspraken ophalen, en geef WattF alleen de uitkomst.

1. De bewoner maakt zelf een opdracht die in één gekozen agenda de afspraken van vandaag zoekt en alleen tijd en titel teruggeeft.
2. WattF start die opdracht af en toe met [`shortcuts run`](https://support.apple.com/guide/shortcuts-mac/apd455c82f02/mac) en leest wat eruit komt.

De bewoner ziet en bepaalt in de opdracht zelf wat WattF krijgt. WattF heeft geen wachtwoord nodig en de agenda wordt niet openbaar.

| Andere manier | Waarom niet |
|---|---|
| Agenda rechtstreeks lezen op de Mac | [macOS kent geen toegang voor alleen lezen](https://developer.apple.com/documentation/eventkit/accessing-the-event-store). Wie wil lezen, mag ook wijzigen en wissen, in alle agenda's |
| Inloggen bij iCloud met een app-wachtwoord | [Apple](https://support.apple.com/102654) noemt geen beperking tot alleen lezen of alleen de agenda. WattF zou een wachtwoord moeten bewaren |
| Openbare agenda met een link | [Iedereen met de link](https://www.iculture.nl/tips/agenda-delen-iphone-ipad-mac/) kan alles lezen |

## Nog niet zeker

- Niet geprobeerd op een Mac: hoe vaak Opdrachten om toestemming vraagt en of het werkt als het scherm vergrendeld is.
- Het scherm is te zien voor iedereen in huis, en op toestellen waar de code is ingevuld. Gevoelige afspraken horen in een andere agenda.
- Afspraken en namen blijven op de Mac, nooit in deze repository.
