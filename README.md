# WattF

**We don't F around.** Wat kost je stroom nu, en wat kun je eraan doen?

WattF is een scherm voor een kleine tablet aan de muur, voor huizen in Nederland. Dezelfde app past op je telefoon. Een kleine computer in huis haalt de prijzen, het weer en de meetwaarden op.

![Het scherm Nu in de voorbeeldwoning, tijdens een dure avond](docs/images/nu.png)

- Je ziet in euro's wat je huis nu per uur kost, en welke uren goedkoop of duur zijn.
- WattF zegt wanneer je beter kunt wassen, drogen of afwassen, en wat dat scheelt.
- Koppel je apparaten, dan bedien je bijvoorbeeld je lampen, vaatwasser en airco op hetzelfde scherm.
- Ook het weer, taken voor het gezin en welke kliko buiten moet staan erop.

WattF zelf vraagt geen account en geen abonnement. Het is een hobbyproject in ontwikkeling, zonder garantie of helpdesk.

## Eerst proberen

Dit kan op je eigen computer, zonder iets te kopen of te koppelen. Je begint in een **voorbeeldwoning**: de stroomprijzen en het weer zijn echt, de apparaten zijn nagebootst. WattF maakt dan geen verbinding met apparaten in je huis.

Nog nooit zoiets gedaan? Volg [de stappen voor een Mac](docs/mac.md). Anders:

1. Installeer [Node.js](https://nodejs.org) 22.18 of nieuwer.
2. [Download WattF](https://github.com/95gmnmg668-creator/WattF/archive/refs/heads/main.zip) en pak het uit.
3. Open een terminal in die map en typ:

```sh
npm install
npm start
```

4. Open http://localhost:4780. Onder het scherm kies je een ander soort dag en schuif je door de uren.

Windows is niet getest.

## In je eigen huis

Dit heb je nodig:

| Wat | Waarom |
|---|---|
| Een slimme meter met een [HomeWizard P1-meter](https://homewizard.com/p1-meter/) | Zo weet WattF wat je verbruikt. Een P1-meter van een ander merk werkt niet |
| Een Raspberry Pi 4 of 5 met geheugenkaart en voeding | Daar draait WattF op, dag en nacht. 1 GB geheugen is genoeg |
| Een tablet of telefoon op dezelfde wifi | Daar kijk je op |
| Een computer | Alleen voor het installeren |

Een dynamisch energiecontract is handig, want dan kun je met het moment geld besparen. WattF kent ANWB Energie, Zonneplan, Energiedirect, NextEnergy, easyEnergy en Essent. Heb je een vast tarief, dan vul je dat zelf in.

1. Volg [WattF op een Raspberry Pi](docs/raspberry-pi.md).
2. Open op je tablet het adres dat aan het eind verschijnt en vul de code in.
3. Kies bij **Instellingen** je energiecontract en een stad in de buurt.
4. Koppel daarna je apparaten, één voor één.

Eerst zonder Raspberry Pi? Met alleen de P1-meter [draait WattF ook op een Mac](docs/meter.md).

## Welke apparaten werken

Koppelen hoeft niet. Zonder koppeling doet WattF niets met een apparaat. Bedienen staat standaard uit en gebeurt pas als jij het toestaat.

| Apparaat | Wat WattF kan | Met echte apparaten geprobeerd |
|---|---|---|
| [HomeWizard P1-meter](docs/meter.md) | Verbruik lezen | Ja |
| [Philips Hue](docs/lampen.md) | Lampen aan en uit, kleur en thema's | Eén lamp schakelen. De knoppen op het scherm nog niet |
| [Bosch-vaatwasser met Home Connect](docs/meter.md#je-vaatwasser-erbij) | Meekijken, starten en stoppen | Koppelen en één keer starten. De knoppen op het scherm nog niet |
| [Daikin met Onecta](docs/meter.md#je-boiler-erbij): warmtepomp, boiler, airco's | Meekijken en bedienen | Meekijken, en een airco bedienen. De rest nog niet |
| [SolarEdge-zonnepanelen](docs/meter.md#je-zonnepanelen-erbij) | Opbrengst lezen, een kwartier tot een half uur later | Nee, alleen nagebootst |
| [LG-tv met webOS](docs/meter.md#je-lg-tvs-erbij) | Zien of hij aan is, en uitzetten | Nee, alleen nagebootst |
| [Wasmachine, droger en oven](docs/herkennen.md), ook als ze niet slim zijn | Herkennen op de P1-meter, nadat je een beurt opneemt | Getest op openbare metingen van echte apparaten |

Voor Bosch, Daikin en SolarEdge maak je één keer een gratis ontwikkelaarsaccount bij de fabrikant. De uitleg staat er stap voor stap bij. Welke cijfers gemeten zijn en welke geschat, staat in [wat is echt en wat niet](docs/stand.md).

## Privacy en veiligheid

- Je metingen, instellingen en inloggegevens blijven op je eigen computer of Raspberry Pi. WattF heeft geen eigen server op internet.
- WattF haalt prijzen, weer en nieuwe versies van internet. Koppel je Bosch, Daikin of SolarEdge, dan gaat dat via de fabrikant. Reistijden komen van TomTom, als je dat instelt.
- Zet WattF niet open naar internet. De verbinding op je wifi is niet versleuteld. Elk nieuw toestel vult één keer een code in.
- Een nieuwe versie komt er alleen op als jij op **Werk bij** tikt.
- Deel de map `data` met niemand. Daar staan je inloggegevens in, en je kunt eraan zien wanneer er iemand thuis is.

## Als het niet lukt

Kijk eerst onderaan [de stappen voor een Mac](docs/mac.md#als-het-niet-lukt) of bij [Als er iets misgaat](docs/raspberry-pi.md#als-er-iets-misgaat). Kom je er niet uit, maak dan [een melding op GitHub](https://github.com/95gmnmg668-creator/WattF/issues). Die is openbaar, dus laat adressen, codes, sleutels en foto's van je eigen scherm weg.

## Ontwikkelen

```sh
npm run dev        # met automatisch verversen
npm run check      # types, lint en tests
npm run e2e        # hele app in de browser, eerst: npx playwright install chromium
npm run preview    # voorbeeld zonder server, in dist-preview/
npm run backtest   # hoe goed was de prijsschatting de afgelopen week?
```

- `shared/`: rekenregels zonder netwerk, zoals tarieven, advies en prijsschatting.
- `server/`: bronnen, koppelingen (`adapters/`), voorbeeldwoning (`sim/`) en de lokale server.
- `web/`: het scherm. Kleuren en prijsgrenzen staan in `shared/bands.ts`, de vormgeving in `web/src/style.css`.
- `preview/`: het voorbeeld zonder server, met dezelfde schermen en berekeningen. Het bevat het weer en de prijzen van het moment waarop je het maakt en ververst zichzelf niet. Daarna, of zonder internet, blijven de verzonnen voorbeelddagen over.
- `pi/`: installeren en bijwerken op een Raspberry Pi.
- `research/`: rekent uit wat automatismes opleveren, met `npm run research`.
- `data/`: jouw instellingen, sleutels en metingen. Staat in `.gitignore` en hoort nooit in de repository.

## Bronnen en licentie

WattF valt onder de MIT-licentie. Prijzen: [Energy-Charts](https://energy-charts.info) (CC BY 4.0, Bundesnetzagentur | SMARD.de), EnergyZero en de openbare tarievendienst van ANWB Energie, die niet officieel gedocumenteerd is en dus kan veranderen. Weer: [Open-Meteo](https://open-meteo.com) (CC BY 4.0). WattF hoort niet bij deze partijen. De baan van het ISS komt van [CelesTrak](https://celestrak.org).
