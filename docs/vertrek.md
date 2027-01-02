# Op tijd vertrekken

WattF zegt op het scherm Nu wanneer iemand weg moet om op tijd te komen, met de drukte op de weg erbij.

- Vanaf een uur van tevoren staat er rustig hoe laat je vandaag weg moet.
- Op het moment zelf wordt de melding groot en klinkt er één keer een geluid.
- Daarna staat er hoeveel minuten je te laat komt. Een half uur later verdwijnt de melding.
- Tik op **Ik ga** als je gaat, of vooraf op **Vandaag niet** als je thuisblijft. Morgen begint WattF gewoon opnieuw.

## De kleur van de auto

De kleur gaat over de drukte, niet over te laat zijn. WattF vergelijkt met wat de weg op die dag en tijd meestal kost. Een file die er elke ochtend staat, heet dus normaal.

| Kleur | Betekent | Langer dan normaal |
|---|---|---|
| Groen | Normaal verkeer | Minder dan 3 minuten of 10% |
| Geel | Iets drukker | Vanaf 3 minuten en 10% |
| Oranje | Druk | Vanaf 5 minuten en 25% |
| Rood | Heel druk | Vanaf 10 minuten en 50% |
| Grijs | Drukte onbekend | WattF rekent met de gewone tijd |

## Instellen

1. Maak een gratis account op [developer.tomtom.com](https://developer.tomtom.com) en kopieer daar je sleutel (API key). [Uitleg van TomTom](https://docs.tomtom.com/platform/documentation/my-tomtom/how-to-get-a-tomtom-api-key).
2. Open in WattF **Instellingen**, zoek **Op tijd vertrekken**, plak de sleutel en tik op **Bewaar**. WattF probeert hem meteen, met een route tussen twee steden.
3. Tik op **Voeg toe** en kies wie. De namen komen uit **Namen van het huishouden**, erboven. Staan die er nog niet, dan typ je de naam. Begin bij de adressen met de straat en tik op het goede adres in de lijst. Kies de dagen en vul per dag in hoe laat je er moet zijn. De eerste tijd geldt voor alle dagen, tot je er een aanpast.
   Een adres is een straat, huisnummer en plaats. Vindt WattF het niet precies, dan zegt het dat en noemt het wat erop lijkt. Het kiest nooit zelf een andere straat. Kent PDOK alleen het huisnummer niet, dan rekent WattF met het midden van de straat.
4. Staan beide adressen er, dan zie je op de kaart de weg waar WattF mee rekent. Rijd je anders, tik dan op een weg waar je langs komt. Klopt het nog niet, tik dan nog een punt aan, tot drie. Een tik op een punt haalt het weg, en **Toch de snelste** haalt alles weg. De snelste weg blijft als stippellijn staan.
5. Kijk of de reistijd klopt en tik op **Bewaar**.

Begin je een keer eerder, tik dan bij je vertrek op **Eén keer anders**. Kies een uur of een half uur eerder, of vul zelf een tijd in. Dat geldt alleen voor de eerstvolgende keer dat je weg moet. Daarna komt de gewone tijd vanzelf terug. Wijzig je het vertrek zelf, dan vervalt de eenmalige tijd.

Parkeren en lopen telt WattF niet mee, dus kies daarvoor een iets vroegere tijd.

## Geluid

- Elk scherm heeft zijn eigen schakelaar bij **Geluid bij vertrek**. Zo kan de tablet geluid maken en je telefoon niet.
- Een browser laat pas geluid toe nadat iemand het scherm heeft aangeraakt. Tik dus één keer op het scherm nadat WattF opnieuw is geopend, en controleer het met **Luister**.
- Er komt geen pushbericht op je telefoon.

## Wat naar buiten gaat

| Dienst | Krijgt | Wanneer |
|---|---|---|
| [PDOK](https://www.pdok.nl) van de overheid | Het adres dat je intikt | Tijdens het typen, vanaf drie tekens, en als je een nieuw adres bewaart |
| [TomTom](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route) | Begin en eind, afgerond op ongeveer honderd meter, de punten die je op de kaart aantikt, en de vertrektijd | Als je de kaart ziet of een punt aantikt, bij het bewaren en rond het vertrek, elke 5 minuten |
| [PDOK](https://api.pdok.nl/kadaster/brt-achtergrondkaart/ogc/v1), met de kaart van het Kadaster | Welk gebied de kaart laat zien | Als je de kaart ziet |

Namen gaan nergens heen. Adressen, namen, werktijden en de sleutel staan in `data/meter/vertrek.json` op je eigen computer. Ze zitten niet in de reservekopie. **Ontkoppel** wist alles. De adressen zijn wel te zien bij Instellingen, voor iedereen die in WattF mag.

TomTom geeft [20.000 vragen per maand gratis](https://docs.tomtom.com/pricing), zonder creditcard. Eén persoon gebruikt er ongeveer 25 tot 50 per dag. Is het op, dan rekent WattF met de gewone tijd en zegt dat erbij.

## Grenzen

- Alleen met de auto, en alleen vertrekken en aankomen op dezelfde dag, met aankomst vanaf 03:00.
- WattF noemt geen files. De tijd hoort bij de route die TomTom het snelst vindt, of bij de snelste route langs jouw punten. Die punten zijn stukjes weg van ongeveer zestig meter rond je tik.
- Sta je vast op je eigen weg, dan stelt WattF geen andere voor.
- De kaart is van Nederland. Bij een lange rit laat hij alleen de grotere wegen zien.
- De kaart komt van het Kadaster (BRT Achtergrondkaart, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.nl)). WattF tekent hem zelf in zijn eigen kleuren.
- Met een echte sleutel en de snelste route is het in gebruik. De route langs eigen punten is nog niet met een echte sleutel geprobeerd. De automatische tests gebruiken nagebootste antwoorden van TomTom.
