# Familieagenda op het scherm

WattF kan onder het advies zeggen wat er zo op de agenda staat, zoals *Robin, je moet om 14:30 naar de kapper.* Nu werkt dat alleen in de voorbeeldwoning, met verzonnen mensen en afspraken. Er is nog geen echte agenda gekoppeld.

- Een afspraak staat er vanaf twee uur van tevoren tot hij begint, hooguit twee tegelijk.
- WattF kijkt alleen naar het tijdstip en de titel.
- Staat er één bekende naam in de titel en kent WattF de plek, dan wordt het een zin. Anders herhaalt hij de titel, zonder te gokken.

## Uitgangspunt voor Apple Agenda

Nog niet gebouwd en niets gekoppeld. WattF draait straks op een Raspberry Pi, en die kan Opdrachten van Apple niet gebruiken. Daarom haalt een Mac die openstaat één keer per dag de afspraken op.

1. De bewoner maakt op de Mac zelf een opdracht in **Opdrachten**. Die zoekt in één gekozen agenda de afspraken van vandaag en de zes dagen erna, en houdt alleen tijd en titel over.
2. De Mac start die opdracht één keer per dag, met [`shortcuts run`](https://support.apple.com/guide/shortcuts-mac/apd455c82f02/mac), en probeert het later opnieuw als hij dicht was.
3. De Mac stuurt de lijst via het eigen netwerk naar de Pi. De nieuwe lijst vervangt de oude helemaal, zodat een geschrapte afspraak ook verdwijnt.

De Mac brengt de lijst, de Pi haalt niets op. De Pi heeft dus geen toegang tot de Mac, geen wachtwoord en geen andere gegevens dan tijd en titel. Voorbije afspraken wist hij.

**Als de Mac dicht blijft**, gaat WattF verder met de dagen die al binnen zijn. Een wijziging van na het ophalen ziet WattF dan nog niet. Daarom:

- Is de lijst ouder dan een dag, dan staat bij de afspraak van wanneer hij is, zoals *Agenda van maandag*.
- Zijn alle opgehaalde dagen voorbij, dan staat er dat de agenda niet is bijgewerkt. Een lege balk zou lijken op een vrije dag.
- Bij Instellingen staat altijd wanneer de agenda voor het laatst is opgehaald.

| Andere manier | Waarom niet |
|---|---|
| Agenda rechtstreeks lezen op de Mac | [macOS kent geen toegang voor alleen lezen](https://developer.apple.com/documentation/eventkit/accessing-the-event-store). Wie wil lezen, mag ook wijzigen en wissen, in alle agenda's |
| Inloggen bij iCloud met een app-wachtwoord | [Apple](https://support.apple.com/102654) noemt geen beperking tot alleen lezen of alleen de agenda. WattF zou een wachtwoord moeten bewaren |
| Openbare agenda met een link | [Iedereen met de link](https://www.iculture.nl/tips/agenda-delen-iphone-ipad-mac/) kan alles lezen |

## Nog niet zeker

- Zeven dagen vooruit, en na één dag laten zien dat de lijst oud is, zijn voorstellen.
- Hoe de Mac zich bij de Pi bekendmaakt. De code die elk toestel invult ligt voor de hand.
- Een afspraak die iemand dezelfde dag toevoegt, komt bij één keer per dag ophalen soms te laat. Vaker ophalen als de Mac toch openstaat lost dat deels op.
- Niet geprobeerd op een Mac: hoe vaak Opdrachten om toestemming vraagt en of het werkt als het scherm vergrendeld is.
- Het scherm is te zien voor iedereen in huis, en op toestellen waar de code is ingevuld. Gevoelige afspraken horen in een andere agenda.
- Afspraken en namen blijven op de Mac en de Pi in huis, nooit in deze repository.
