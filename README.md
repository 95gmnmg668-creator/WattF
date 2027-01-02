# WattF

**We don't F around.** Wat kost je stroom nu, en wat kun je eraan doen?

WattF is een scherm voor een kleine tablet aan de muur, voor huizen in Nederland. Je ziet in euro's wat je huis nu kost en wanneer je beter kunt wachten. Eromheen staan het weer, de agenda, taken, je apparaten en de sterrenhemel. Dezelfde app past op je telefoon.

![Het scherm Nu in de voorbeeldwoning, tijdens een dure avond](docs/images/nu.png)

Een kleine computer in huis haalt alles op. WattF zelf vraagt geen account en geen abonnement. Het is een hobbyproject in ontwikkeling, zonder garantie of helpdesk.

## Wat WattF kan

**Stroom en kosten**

- **Nu**: wat je huis per uur kost, met een klok die goedkope en dure uren laat zien. Morgen staat erbij, bekend of geschat.
- **Tips**: wanneer je beter kunt wassen, drogen, afwassen, douchen of verwarmen, en wat dat scheelt. Pas vanaf 10 cent.
- **Vandaag en gisteren**: wat vandaag tot nu toe kost, waar je op uitkomt, waar je geld heen ging, wat lang aanstond en wat je bespaarde.
- **Zonnepanelen**: wat ze opleveren, in een eigen ring op de klok.
- **Verwarming**: of je warmtepomp meer verbruikt dan [een jaar eerder](docs/meter.md#verwarming-vergeleken-met-een-jaar-eerder), omgerekend naar het weer van nu.

![Terugblik op gisteren, met de kosten per apparaat](docs/images/terugblik.webp)

**Je apparaten**

- [Lampen](docs/lampen.md) aan en uit, per lamp, per kamer of heel beneden, met kleur en thema's.
- Vaatwasser starten, meteen of op het goedkoopste moment. WattF zegt wanneer hij klaar is, en wie hem uitruimt krijgt een compliment.
- Airco's, verwarming en boiler bedienen, en tv's uitzetten.
- Wasmachine, droger en oven [herkennen aan hun verbruik](docs/herkennen.md), ook als ze niet slim zijn.

Wat daarvan met echte apparaten is geprobeerd, staat bij [Welke apparaten werken](#welke-apparaten-werken).

**[Het weer](docs/weer.md)**

- De verwachting voor jouw plaats, en regen per 5 minuten. De tekening op het scherm volgt de lucht buiten.
- Meldingen bij mist, storm, onweer, sneeuw en ijzel. Het zijn geen officiële waarschuwingen.
- Tips zoals *was buiten*, *ramen dicht* en *vorst op komst*.
- Jas aan of niet, met een eigen advies voor wie het snel koud of warm heeft.

![Het weer van nu, met de komende uren en het jasadvies](docs/images/weer.webp)

**Het gezin**

- [Agenda](docs/agenda.md): de eerstvolgende afspraken, vanaf je iPhone. Met een echte iPhone geprobeerd met één afspraak, het dagelijkse tijdstip nog niet.
- [Niet vergeten](docs/taken.md): korte taken, zoals melk of stofzuigen.
- [Op tijd vertrekken](docs/vertrek.md): hoe laat iemand weg moet, met de drukte op de weg.
- [Kliko](docs/kliko.md): welke er buiten moet, vanaf de avond ervoor.
- [Punten](docs/punten.md): voor wie de kliko buiten zet of de vaatwasser uitruimt.
- Aftellen met oud en nieuw.
- Versiering in de tekening met Sinterklaas, Kerst en Pasen.

**[De sterrenhemel](docs/sterrenhemel.md)**

- Op een heldere avond zie je op Nu welke planeet te zien is, of de maan.
- Een tik opent de hemel boven je huis, met sterrenbeelden. Vandaar vlieg je in 3D door het zonnestelsel van dit moment.
- Ook nevels en sterrenstelsels, ruimtevaartuigen, en wanneer het ruimtestation ISS overkomt.

![Saturnus in het zonnestelsel](docs/images/zonnestelsel.webp)

<sub>Kaarten: Solar System Scope (CC BY 4.0), NASA, USGS en Ruslan Kabatsayev (maan, CC BY-SA 4.0), verkleind. Sterren: d3-celestial.</sub>

**En verder**

- [Vragen stellen](docs/spraak.md) in gewone taal, zoals *kan de was nu aan?* Je typt of dicteert ze.
- Licht of donker, en zelf kiezen welke knoppen op het eerste scherm staan.
- Een OLED-scherm beschermen tegen inbranden. Dan wordt het na 5 minuten zwart, met alleen wat stroom nu kost.
- De batterij van een Android-tablet aan de muur, als WattF daar in Fully Kiosk Browser draait. Dat vraagt de Plus-versie, met *Enable JavaScript Interface* aan onder *Advanced Web Settings*. Een website in Fully kan dan meer met de tablet, dus open er alleen WattF in.
- Bijwerken en een reservekopie maken met een tik, en een logboek van wat er misging.

De foto's komen uit de voorbeeldwoning. Namen, bedragen en afspraken daarop zijn verzonnen.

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
| [Andere apparaten](docs/aansluiten.md), zoals een meetstekker, PlayStation 5 of via Home Assistant | Meekijken | Nee, alleen nagebootst. Kan nog niet in de installatie op de Raspberry Pi |

Voor Bosch, Daikin en SolarEdge maak je één keer een gratis ontwikkelaarsaccount bij de fabrikant. De uitleg staat er stap voor stap bij. Welke cijfers gemeten zijn en welke geschat, staat in [wat is echt en wat niet](docs/stand.md).

## Privacy en veiligheid

- Je metingen, instellingen en inloggegevens blijven op je eigen computer of Raspberry Pi. WattF heeft geen eigen server op internet.
- WattF haalt prijzen, weer en nieuwe versies van internet. Koppel je Bosch, Daikin of SolarEdge, dan gaat dat via de fabrikant. Reistijden komen van TomTom en de kaart daarbij van het Kadaster, als je dat instelt.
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

## Waarmee is het gemaakt

**AI.** De code, tests en uitleg zijn geschreven met [Claude Code](https://claude.com/claude-code) van Anthropic. Een mens bedenkt wat WattF moet doen, kiest hoe het eruitziet en keurt het goed. In WattF zelf zit geen AI: de tips en antwoorden zijn vaste rekenregels.

**Bouwstenen.** [Node.js](https://nodejs.org), [TypeScript](https://www.typescriptlang.org), [React](https://react.dev) en [Vite](https://vite.dev). Voor de hemel [three.js](https://threejs.org), astronomy-engine en satellite.js. Verder Zod, ws en lgtv2. Testen gaat met Vitest, Playwright en ESLint. Lettertypen: Inter en Space Grotesk. De volledige lijst staat in [package.json](package.json).

**Gegevens van internet**

| Wat | Bron |
|---|---|
| Stroomprijzen | [Energy-Charts](https://energy-charts.info) (CC BY 4.0, Bundesnetzagentur \| SMARD.de), EnergyZero en de tarievendienst van ANWB Energie. Voor die laatste twee zijn geen voorwaarden gevonden. Ze kunnen veranderen of stoppen |
| Weer | [Open-Meteo](https://open-meteo.com) (CC BY 4.0). De gratis dienst is [alleen voor niet-commercieel gebruik](https://open-meteo.com/en/terms), en dat mag thuis |
| Regen per 5 minuten | [Buienradar](https://www.buienradar.nl), [alleen voor niet-commercieel gebruik](https://www.home-assistant.io/integrations/buienradar) |
| Drukte op de weg | [TomTom](https://developer.tomtom.com), met je eigen gratis sleutel |
| Kaart bij het vertrek | [BRT Achtergrondkaart](https://api.pdok.nl/kadaster/brt-achtergrondkaart/ogc/v1) van het Kadaster, via PDOK (CC BY 4.0) |
| Baan van het ISS | [CelesTrak](https://celestrak.org) |
| Vaatwasser, Daikin en zonnepanelen | Home Connect, Daikin Onecta en SolarEdge, als je ze koppelt |

**Opgezocht bij anderen.** Hoe je met een apparaat praat, is opgezocht in documentatie van fabrikanten en in open-sourceprojecten, zoals homewizard-energy-api, homebridge-daikin-local, playactor en ioBroker.homeconnect. Daar is geen code uit overgenomen. De lijst met licenties staat in [docs/devices.md](docs/devices.md#bekeken-open-sourceprojecten).

## Licentie

De code van WattF valt onder de [MIT-licentie](LICENSE). De kaarten, foto's en modellen van de sterrenhemel niet: die komen van onder meer NASA, ESA/Hubble, ESO, NOIRLab, Solar System Scope en Stellarium en hebben [hun eigen voorwaarden](web/src/space/README.md). Wil je WattF commercieel gebruiken, zoek dan eerst andere bronnen voor het weer en de regen, en vraag na of je de stroomprijzen mag gebruiken. WattF hoort niet bij de merken en diensten die hier genoemd worden.
