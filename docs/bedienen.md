# Elk apparaat bedienen via WattF

Bronnenonderzoek van 22 december 2026. Daarbij is geen echt apparaat benaderd. Sinds 23 december kan WattF de vaatwasser starten, standaard uit. Die dag is een echte machine één keer gestart, samen met de bewoner. De rest beschrijft wat ervoor nodig is. Hoe WattF opdrachten veilig afhandelt, staat in [ADR 0005](decisions/0005-control.md).

Hoe zeker iets is:

- **Fabrikant**: staat in documentatie van de fabrikant.
- **Gebruikers**: volgt uit projecten of ervaringen van anderen, de fabrikant belooft het niet.
- **Afgeleid**: onze eigen conclusie of berekening.
- **Nagelezen in code**: letterlijk gezien in de broncode of in de meegeleverde testgegevens van een bestaand project. Onderaan staat per apparaat wat dat betreft.

## Overzicht

| Apparaat | App | Beste weg voor WattF | Wat WattF kan bedienen | Belangrijkste grens |
|---|---|---|---|---|
| Daikin-warmtepomp | Onecta | Onecta-cloud, eventueel later Daikin HomeHub | Watertemperatuur hoger of lager, ruimtetemperatuur, aan en uit | 200 verzoeken per dag voor alle Daikin-apparaten samen |
| Warmwaterboiler aan de warmtepomp | Onecta | Zelfde weg | Gewenste temperatuur, gewoon of versneld opwarmen | De legionellacyclus blijft van de warmtepomp |
| Daikin-airco | Onecta | Lokaal als het wifi-deel dat kan, anders Onecta | Aan, uit, stand, temperatuur, ventilator | Veel nieuwe wifi-delen hebben geen lokale toegang |
| SolarEdge-omvormer | mySolarEdge | Eerst de functie van SolarEdge zelf | Productie begrenzen | Eén verbinding tegelijk, alleen via de netwerkkabel |
| HomeWizard P1 | HomeWizard Energy | Lokaal | Niets, meet alleen | Weet niet welk apparaat stroom gebruikt |
| Bosch-vaatwasser | Home Connect | Officiële Home Connect-API | Programma kiezen, starten, starttijd verschuiven | Start op afstand moet op de machine aanstaan |
| Miele-wasmachine en -droger, niet slim | Geen | Advies op het scherm | Niets | Een schakelstekker is geen oplossing |
| Philips Hue | Hue | Lokaal | Aan, uit, dimmen, scènes | Meet geen verbruik |
| Hue Sync Box | Hue Sync | Lokaal | Synchroniseren aan of uit, energiestand | Alleen nuttig als hij nu altijd aanblijft |
| LG-tv (2020 en 2021) | LG ThinQ | Lokaal | Uit, beeld uit, energiestand, aan | Aanzetten vraagt een stand die zelf stroom kost |
| Apple TV | Woning, Afstandsbediening | Home Assistant | Slaapstand en wekken | Breekt soms na een update van Apple |
| PlayStation 5 | PS App | Lokaal, eenmalig koppelen | Ruststand en wekken | Nooit de stroom eraf |
| Gamingcomputer | Geen | Klein hulpprogramma op de pc | Slaapstand en wekken | Nooit de stroom eraf |
| Laptops | Geen | Niet koppelen | Niets | Verbruik is te klein |
| Philips-airfryer zonder wifi | HomeID, alleen recepten | Advies op het scherm | Niets | Niet op afstand inschakelen |
| Oude tv zonder updates | Geen | Buiten het netwerk houden | Niets | Beveiliging |
| FRITZ!Box | FRITZ!App | Lokaal, alleen lezen | Niets nodig | Kan wel helpen zien of er iemand thuis is |

## Wat het onderzoek verandert

1. **De airco kan waarschijnlijk niet lokaal.** Meerdere eigenaren van het wifi-deel BRP069C4x zien alle bekende lokale adressen weigeren. Onecta is dan de enige weg zonder extra hardware.
2. **Alle Daikin-apparaten delen één dagbudget.** Daikin geeft particulieren 200 verzoeken per dag en verhoogt dat niet. Warmtepomp, boiler en airco's doen dat samen.
3. **SolarEdge heeft zelf al een stand voor negatieve prijzen.** Die hoeft WattF niet na te bouwen. Wel schakelt hij volgens een gids de panelen helemaal uit, ook voor eigen gebruik.
4. **De vaatwasser kan nu al op het goedkoopste uur starten**, met *Smart Start* in de Home Connect-app of met de HomeWizard-app. Handig om te proberen, en een voorbeeld om beter te doen.
5. **Miele verbiedt in handleidingen van warmtepompdrogers een schakelbaar stopcontact, vanwege brandgevaar.** Een meetstekker met schakelaar valt daar mogelijk ook onder.
6. **Wekbaar houden kost stroom.** Een tv, console of pc op afstand aan kunnen zetten is alleen gemak. Uitzetten is wat bespaart.
7. **Salderen stopt op 1 januari 2027.** Eigen zonnestroom direct gebruiken wordt daarna meer waard, dus boiler, vaatwasser en airco op zon worden belangrijker.
8. **Home Assistant is bijna niet nodig.** Alleen de Apple TV heeft het nu nodig. De Daikin-apparaten kunnen rechtstreeks via Onecta *(afgeleid)*.

## Daikin-warmtepomp en boiler

**App:** Onecta. Aanmelden met een Daikin-account.

### Wegen

| Weg | Lezen | Bedienen | Nodig | Zekerheid |
|---|---|---|---|---|
| **Onecta-cloud** | Temperaturen, standen, verbruik met ongeveer een uur vertraging | Watertemperatuur, aan en uit, versneld opwarmen, verschuiving van de verwarmingswatertemperatuur of ruimtetemperatuur | Ontwikkelaccount bij Daikin, geen hardware | Gebruikers, veel gebruikt |
| **Daikin HomeHub (EKRHH)** | Temperaturen, storingen, status | Watertemperatuur 30 tot 60 °C, slimme stand 0 tot 3, vermogensgrens tot 20 kW | Kastje van ruim € 300 tot € 600, installateur, geschikte firmware (7.8.0 of hoger). Kan ook airco's in stand en vermogen begrenzen | Fabrikant |
| **Slimme contacten (SG Ready)** | Niets | Vier standen: normaal, uit, aanbevolen aan, gedwongen aan | Twee relais en een instelling door de installateur | Fabrikant |
| **ESPAltherma** | Heel veel interne waarden | Alleen aan/uit-relais en slimme contacten | Zelfbouw op een interne aansluiting | Gebruikers |
| **P1P2MQTT** | Heel veel | Ook watertemperatuur | Zelfbouwprint op de thermostaatbus, model van belang | Gebruikers, op eigen risico |
| **Oude LAN-adapter (BRP069A61 of A62)** | Temperaturen | Volledig lokaal: watertemperatuur, aan en uit, verschuiving van de verwarming | Alleen interessant als hij er al zit, bij oudere Altherma's | Gebruikers, de maker noemt het een vroege versie |

**Keuze:** zit er al een LAN-adapter in, dan is die lokaal en zonder dagbudget. Anders begin met Onecta. Dat kost niets extra en doet alles wat de boiler nodig heeft. Koop de HomeHub pas als blijkt dat het dagbudget of de cloud echt in de weg zit.

### Per bouwjaar: welke adapter

| Serie | Voor de Onecta-app | Lokaal via Daikin |
|---|---|---|
| Altherma 3 R met `-E` in de naam van de binnenunit | WLAN-kaartje BRP069A78, [wordt met de unit meegeleverd](https://www.daikin.eu/content/dam/global-assets/internet-denv/catalogues_brochures/commercial/Daikin%20Altherma%203%20R%20Product%20Catalogue%20ECPEN22-786.pdf). Bij slecht bereik vervangt een losse wifi-module (BRP069A71) hem | HomeHub staat op de lijst, samen met een buitenunit ERGA-EV. De oude LAN-adapter staat er niet bij |
| Altherma 3 R met `-D`, en `-CB` | LAN-adapter BRP069A61 of A62 | Die LAN-adapter zelf |

**Voor de `-E`-serie is dus geen extra adapter nodig om te beginnen.** Het kaartje zit in het zakje met toebehoren en moet in de gleuf van het bedienpaneel zijn gestoken. Staat de warmtepomp al in de Onecta-app, dan is dit in orde. Anders is het te controleren zonder iets open te maken: het menu *Draadloze gateway* verschijnt alleen als het kaartje erin zit ([gebruikershandleiding](https://discoveryhomesltd.uk/wp-content/uploads/2026/02/Daikin-ASHP-EHBH_X-Operation-Manual.pdf)).

De HomeHub vraagt op het bedienpaneel firmware 7.8.0 of hoger. Voor de slimme contacten noemt de [optielijst](https://www.daikin.es/content/dam/MDM/TechnicalDrawings/HEATING/EHB(H-X)-E(6V-9W)/en/EHBH-E(6V.9W).EHBX-E(6V.9W)_comb_3D130018D_EN.pdf) een relaisset, EKRELSG.

**Madoka-thermostaat (BRC1HHD).** Dit is een kamerthermostaat met een draad naar de warmtepomp. Hij heeft bluetooth voor updates en instellingen, geen wifi. WattF koppelt er dus niet mee, maar met de warmtepomp zelf. Regelt de Madoka de warmtepomp, dan is de kamertemperatuur de waarde die WattF via Onecta zou aanpassen *(afgeleid)*. In een bewaard antwoord met die regeling was de kamertemperatuur te wijzigen van 12 tot 30 °C in stappen van 0,5 °C *(nagelezen in code)*. De bewoner die aan de Madoka draait, wint altijd.

### Wat WattF moet bouwen

- Rechtstreeks koppelen met de Onecta-cloud, zodat Home Assistant niet nodig is. [daikin-controller-cloud](https://github.com/Apollon77/daikin-controller-cloud) (MIT, Node) past bij WattF.
- Eén lezing van alle Daikin-apparaten tegelijk, elke 15 minuten. Dat raadt de maker van `daikin-controller-cloud` aan. Het zijn 96 van de 200 verzoeken per dag, zodat er ruim honderd overblijven voor opdrachten en controles *(afgeleid)*.
- Het budget telt over een schuivende periode, het begint dus niet om middernacht opnieuw. Houd altijd een reserve voor opdrachten van mensen. Bij een blokkade wachten, want doorvragen verlengt hem.
- Grenzen en stapgrootte van de boilertemperatuur staan in het antwoord van Onecta zelf. WattF leest die en verzint ze niet. In zes van de acht bewaarde Altherma-antwoorden bij [homebridge-daikin-cloud](https://www.npmjs.com/package/homebridge-daikin-cloud) was dat 30 tot 60 °C in stappen van 1 °C *(nagelezen in code)*. De andere twee stonden op een schema.
- **Eerst `heatupMode` lezen.** Bij `reheatOnly` was de boilertemperatuur in alle zes die antwoorden te wijzigen. Bij `reheatSchedule` was hij in beide antwoorden alleen te lezen, ook als het warme water aanstond. Die twee lijken van dezelfde installatie te komen, dus dit is een sterke aanwijzing en geen bewijs. De stand zelf is via Onecta niet te wijzigen, dat moet op de warmtepomp *(nagelezen in code)*.
- De verwarming is te verschuiven van -10 tot +10 °C als de pomp op een weercurve draait. Bij een vaste watertemperatuur is er geen verschuiving, maar een gewone temperatuur *(nagelezen in code)*.
- Per waarde kijken of Onecta hem op dat moment laat wijzigen. Gebruikers zagen waarden tijdelijk op "alleen lezen" springen, of een aan-uitknop verdwijnen tot de gateway opnieuw was gestart. WattF moet dan zeggen dat bedienen nu niet kan.
- Na een opdracht een tot twee minuten wachten met controleren.

### Wat jij moet doen

1. Een account maken op `developer.cloud.daikineurope.com`, met dezelfde aanmelding als in de Onecta-app.
2. Daar een app registreren en twee sleutels aan WattF geven. Het terugkeeradres moet met `https` beginnen en mag niet `localhost` zijn. De stappen staan in [Je boiler erbij](meter.md#je-boiler-erbij).
3. De modelnaam van binnen- en buitenunit opzoeken, op het typeplaatje of de offerte. Daarmee is duidelijk welke andere wegen openstaan.
4. Aan de installateur vragen om de boiler op *alleen nawarmen* te zetten. Bij een schema kan WattF hem waarschijnlijk niet bijsturen.

### Grenzen die in de code horen

- **Legionella:** de wekelijkse cyclus loopt bij Daikin door, ook als het warme water uitstaat. Schakelt iemand het water uit tijdens die cyclus, dan volgt storing AH. WattF schakelt het warme water daarom niet uit, maar verandert alleen de gewenste temperatuur. Daikin schrijft niet wat er gebeurt als die tijdens de cyclus verandert. Is het water minstens 58 °C en ruim warmer dan ingesteld, dan loopt de cyclus mogelijk en weigert WattF de opdracht.
- **Moment van de cyclus:** Milieu Centraal raadt aan om die tussen 10:00 en 16:00 of tussen 21:00 en 07:00 te zetten. Dat is een eenmalige instelling op de warmtepomp, geen taak voor WattF.
- **Ondergrens:** Milieu Centraal noemt 50 tot 55 °C voor dagelijks gebruik en wekelijks boven 60 °C. Een vergelijkbaar project gebruikt 50 °C normaal, 45 °C verlaagd en 43 °C als bodem. Lager dan dat is geen goed idee zonder dat de cyclus aantoonbaar werkt.
- **Gekozen: WattF gaat niet onder 50 °C.** Techniek Nederland noemt onder 48 °C een groeigebied voor legionella, en bij minder dan 55 °C minimaal wekelijks boven 60 °C opwarmen, volgens de norm NEN 1006 ([presentatie, maart 2024](https://technieknederland.nl/media/gvnna1cz/warmtepompen-en-legionella-20-maart-2024pdf-1.pdf)). Het [RIVM](https://www.rivm.nl/vragen-en-antwoorden-legionellose) is strenger en noemt voor een boiler minstens 60 °C. De 50 °C klopt dus alleen als de wekelijkse cyclus aanstaat. Bij Daikin staat die [standaard aan](https://www.daikin.eu/en_us/faq/how-does-the-anti-legionella-function-work.html), maar de installateur kan dat veranderen en via Onecta is het niet gevonden. Kijk het dus na op de warmtepomp.
- **Versneld opwarmen is de dure stand.** Volgens de handleiding helpt het elektrische element dan mee. Voor "even goedkoop bijwarmen" dus gewoon de temperatuur hoger zetten, niet versneld opwarmen. Zo doet WattF het ook. In de [handleiding van een vergelijkbaar model](https://www.daikin.co.uk/content/dam/document-library/user%20reference%20guide/heat/Air%20to%20water%20heat%20pump%20low%20temperature/EABHX-D6V9W,EAVHX-D6V9WG_4PEN556071-1A_2019_12_User%20reference%20guide_English.pdf) staat dat het element het water dan verwarmt.
- **Wanneer de warmtepomp begint:** bij alleen nawarmen pas een aantal graden onder de ingestelde temperatuur. In de [instellingentabel van een ander model](https://www.daikin.co.uk/content/dam/document-library/installation-manuals/heat/air-to-water-heat-pump-low-temperature/ebla04-08/EBLA04-08EV3.EBLA04-08E3V3.EDLA04-08EV3.EDLA04-08E3V3_Field%20settings%20table_4PEN685235-1_English.pdf) is dat standaard 8 °C, en de installateur kan het wijzigen. Voor deze warmtepomp is het niet gevonden. WattF rekent daarom met het gemiddelde van 4, 6, 8 en 10 graden *(aanname)*.
- **Boven 55 °C helpt het element mee, bij kou al boven 50 °C.** Dat schrijft Daikin in de [installateurshandleiding](https://www.daikin.nl/content/dam/document-library/Installer-reference-guide/heat/EHBH-D6V,%20EHBH-D9W,%20EHBX-D6V,%20EHBX-D9W,%20ERGA04-08DV,%20ERGA04-08DVA_4PNL496758-1B_2019_10_Installer%20reference%20guide_Dutch.pdf) van de `-D`-serie, die daarom een instelling onder 55 °C aanraadt. De handleiding van de `-E`-serie was niet te openen. WattF warmt bij kou dus niet verder op dan 50 °C.
- **Losse boiler met eigen element.** De EKHWS-D3V3-boilers hebben een element van 3 kW in het vat zelf, op een eigen groep. Het vat mag tot 75 °C, maar dat haalt de warmtepomp niet alleen. Springt het element bij, dan is dat op de P1-meter te zien als een sprong van ongeveer 3 kW *(afgeleid)*. WattF kan zo waarschuwen dat er duur wordt opgewarmd.
- **Wat een grote boiler oplevert:** een vat van 300 liter (292 liter water) van 45 naar 50 °C brengen kost ongeveer 1,7 kWh warmte. Met een warmtepomp die er 2,5 keer zijn stroom uit haalt is dat 0,7 kWh stroom, met het element 1,7 kWh *(afgeleid, de 2,5 is een aanname)*. Het vat zelf verliest volgens het [gegevensblad](https://www.puntoenergiaitalia.com/attachment/1229-ds-daikin-altherma-ekhws-d3v3-enpdf) 1,6 kWh warmte per etmaal, dus een paar uur eerder opwarmen kost bijna niets extra.
- Verwarming bijsturen via een kleine verschuiving van de watertemperatuur, niet via aan en uit. Vaak schakelen is slecht voor de compressor: de makers van de cloudkoppeling raden minstens tien minuten ertussen aan.

### Wat anderen al maakten

- [heat-pump-forecast-optimizer](https://github.com/Maverick3008/home-assistant-heat-pump-forecast-optimizer) (MIT): verschuift warm water naar het warmste deel van de dag, omdat een warmtepomp dan zuiniger is. Bewaakt een bodem van 43 °C en de legionellacyclus. Lijkt het meest op wat WattF wil.
- [ha-heatpump-dhw](https://github.com/FutureCow/ha-heatpump-dhw): Nederlands bruikbaar, met een duidelijke rangorde: legionella, veel zon, zon, prijs, vakantie, douchetijd. Leert hoe snel de boiler opwarmt en afkoelt, en slaat goedkope nachtstroom over als er morgen veel zon komt. Licentie niet gevonden.
- [home-energy-manager](https://github.com/albinati/home-energy-manager) (Apache-2.0): stuurt een Altherma via Onecta op uurprijzen. Les van de maker: de weercurve van Daikin laten staan en alleen verschuiven, en de boiler op een vast en voorspelbaar plan.
- [Smart grid for Daikin](https://daikin.erikeng.se/en-nl/): webdienst die via Onecta verwarming en warm water naar goedkope uren schuift, ook in Nederland. Rekent zonder belasting en netkosten.
- [daikin_onecta](https://github.com/jwillemsen/daikin_onecta) (GPL-3.0): de meest gebruikte koppeling met Home Assistant.
- [ha-daikin-home-hub](https://github.com/julioromano/ha-daikin-home-hub) (MIT): voor de HomeHub. De maker meldt dat er nog niets op echte hardware is bevestigd.
- De HomeHub neemt alleen veranderingen over, en Daikin raadt aan om de gewenste stand af en toe opnieuw te sturen. "Gedwongen uit" geldt bij airco's hooguit twee uur en is dan niet door bewoners te doorbreken. WattF gebruikt die stand dus niet.
- Ervaring met de HomeHub in evcc: "aanbevolen aan" warmt de boiler niet altijd, en werkt volgens gebruikers niet als de pomp al verwarmt.

**Nog onzeker:** welke firmware het bedienpaneel heeft, en of de installateur de boiler op "alleen nawarmen" of op een schema zette. Dat tweede kan WattF na het koppelen zelf uitlezen.

**Bronnen:** [Daikin over de grenzen van de API](https://www.daikin.eu/en_us/product-group/control-systems/daikin-developer-portal.html), [welke modellen bij welke adapter horen](https://www.daikin.eu/en_us/product-group/control-systems/onecta/connectable-units.html), [handleiding HomeHub](https://www.daikin-ce.com/content/dam/document-library/Installer-reference-guide/heat/accessories/ekrhh/EKRHH_Installer%20reference%20guide_4PEN744838-1E_English.pdf), [handleiding LAN-adapter](https://www.daikin.hr/content/dam/document-library/Installer-reference-guide/ctrl/brp069a61/BRP069A61.BRP069A62_Installer%20reference%20guide_4PEN464229-1E_English.pdf), [lokale koppeling LAN-adapter](https://github.com/tadasdanielius/daikin_altherma) (MIT), [handleiding Altherma 3 R F](https://www.daikin.fr/content/dam/document-library/user%20reference%20guide/heat/Air%20to%20water%20heat%20pump%20low%20temperature/ebvz-d6v/EBVZ-D6V.EBVZ-D9W_User%20reference%20guide_4PEN643608-1B_English.pdf), [Daikin over legionella](https://www.daikin.eu/en_us/faq/how-does-the-anti-legionella-function-work.html), [Milieu Centraal](https://www.milieucentraal.nl/energie-besparen/duurzaam-verwarmen-en-koelen/slim-verwarmen-met-een-warmtepomp/), [vergelijking van alle lokale wegen](https://blog.netk.nl/2025/daikin-altherma-3-local-control/), [ESPAltherma](https://github.com/raomin/ESPAltherma), [P1P2MQTT](https://github.com/Arnold-n/P1P2MQTT), [ervaringen in evcc](https://github.com/evcc-io/evcc/issues/20654), [waarde tijdelijk alleen lezen](https://github.com/jwillemsen/daikin_onecta/issues/616), [verdwenen aan-uitknop](https://github.com/jwillemsen/daikin_onecta/issues/873).

## Daikin-airco

**App:** Onecta. Oudere modellen gebruikten Daikin Online Controller.

Welke weg kan, hangt af van het wifi-deel:

| Wifi-deel | Lokaal | Bron |
|---|---|---|
| BRP069A en BRP069B | Ja, de oude lokale verbinding | Gebruikers |
| BRP069C4x met firmware 1.x | Bij één gedocumenteerd exemplaar wel | Gebruikers |
| BRP069C4x met firmware 2.0 tot en met 2.6 | Nee, elk bekend adres geeft "niet gevonden" | Meerdere gebruikers, tot oktober 2026 |
| Firmware 2.8 en hoger | Ja, de nieuwe lokale verbinding, bij bepaalde modellen | Gebruikers. Niemand in de gevonden meldingen kreeg 2.8 op een C4x |

**Keuze:** lokaal als het lukt, anders Onecta. Dan telt de airco mee in het gedeelde dagbudget. Voor een airco is elke vijftien minuten lezen genoeg.

**Extra mogelijkheid:** [Faikout](https://codeberg.org/RevK/ESP32-Faikout) (GPL) is een klein los printje in de binnenunit dat de airco volledig lokaal bedient. Veel Perfera-modellen staan als werkend op de lijst. De unit moet er wel voor open, er zit gevaarlijke spanning in en dit kan gevolgen hebben voor de garantie *(afgeleid)*. Alleen overwegen als Onecta tegenvalt.

**Ventilator en luchtzuivering:** Onecta geeft per stand door welke ventilatorstanden er zijn (`fanControl`: automatisch, stil of een vaste stand), en bij sommige modellen `streamerMode`, de luchtzuivering. In vier bewaarde antwoorden bij [homebridge-daikin-cloud](https://www.npmjs.com/package/homebridge-daikin-cloud) hadden de airco's van het type `dx4` allebei, met vijf vaste standen. Een ouder type had drie standen en geen luchtzuivering *(nagelezen in code)*. De luchtzuivering werkt alleen als de unit draait, en kan zoemen ([handleiding](https://www.daikin.nl/content/dam/document-library/user%20reference%20guide/ac/Split/CTXM-R,FTXM-R_4PNL518786-5F_User%20reference%20guide_Dutch.pdf)).

**Bedienen:** aan, uit, verwarmen, koelen, drogen, temperatuur, ventilator, zuinige stand. Bij de oude lokale verbinding moet elke opdracht alle waarden bevatten, dus altijd eerst lezen. Anders verandert WattF ongemerkt de ventilatorstand.

**Grenzen:** voor alles wat WattF ooit vanzelf doet minstens tien minuten tussen aan en uit. Iemand die zelf tikt, mag een vergissing meteen herstellen. Verder nooit vanzelf tegelijk koelen en verwarmen met de warmtepomp.

**Wat jij moet doen:** in Onecta bij de airco het type wifi-deel en de firmware opzoeken. Zelf niet updaten in de hoop op lokale toegang: in mei 2026 meldden gebruikers dat units na een update onbereikbaar werden.

**Bronnen:** [ervaringen met BRP069C4x](https://community.home-assistant.io/t/daikin-brp069c4x-wifi-adapter-and-local-api/945782), [melding oktober 2026](https://github.com/fredrike/pydaikin/issues/169), [het exemplaar met firmware 1.x](https://github.com/daimik/Daikin-BRP069C4x-Local-API), broncode van [pydaikin 2.26](https://pypi.org/project/pydaikin/), die deze wifi-delen onder 2.8 als niet ondersteund aanmerkt, en de [lijst met modellen voor Faikout](https://codeberg.org/RevK/ESP32-Faikout/wiki/List-of-confirmed-working-air-con-units).

## SolarEdge-omvormer

**App:** mySolarEdge. De installateur gebruikt SetApp of SolarEdge Go.

### Wegen

| Weg | Wat het doet | Zekerheid |
|---|---|---|
| **Negatieve tariefoptimalisatie in mySolarEdge** | Stopt vanzelf bij negatieve prijzen. Belasting, opslag en btw vul je zelf in | Fabrikant biedt het aan. Een gids meldt dat de panelen dan helemaal uitgaan, dus ook niet voor eigen verbruik |
| **Exportgrens** | Beperkt alleen wat het net op gaat, tot 0 W. Het huis blijft op zon draaien | Fabrikant. Vereist een extra meter die op de omvormer is aangesloten. De P1-meter telt daarvoor niet *(afgeleid)* |
| **Tijdelijke grens via Modbus** | WattF stuurt een percentage dat vanzelf vervalt als WattF stopt | Fabrikant, getest door gebruikers. Of het op dit exemplaar werkt is onbekend |
| **Vaste grens via Modbus** | Blijft staan tot iemand hem terugzet | Staat in geheugen dat slijt, dus niet vaak schrijven |

**Keuze:** zet eerst de stand van SolarEdge zelf aan. Wil je bij negatieve prijzen wel je eigen zonnestroom gebruiken, dan is de tijdelijke grens de juiste bouwsteen: WattF leest met de P1 wat het huis vraagt en laat de omvormer precies dat leveren.

### Technisch, voor later

- **De bronnen spreken elkaar tegen.** [evcc](https://github.com/evcc-io/evcc) gebruikt voor de omvormer juist `0xF001` en legt elke wijziging vast met `0xF100` *(nagelezen in code)*. SolarEdge beschrijft `0xF322` als de waarde voor voortdurend bijsturen, die niet wordt bewaard. Voor een grens die elke paar seconden verandert past `0xF322` dus beter *(afgeleid)*. Een gebruiker zag die oudere waarde heen en weer springen, terwijl `0xF322` bleef staan. Controleer altijd of de productie echt daalt, teruglezen bewijst niets. De statuswaarde "begrensd" is volgens SolarEdge maar op bepaalde netten in Japan en Noord-Amerika ondersteund.
- Dynamische grens: register `0xF322` (0 tot 100%), na inschakelen met `0xF300`. `0xF310` bepaalt na hoeveel seconden zonder opdracht de terugvalstand geldt, `0xF312` welke stand dat is. Zet die op 100%, dan komt de volle productie vanzelf terug als WattF uitvalt.
- Vooraf eenmalig: geavanceerde regeling aan (`0xF142`) en vastleggen (`0xF100`). Dat verandert installateursinstellingen, dus alleen met toestemming en liefst samen met de installateur.
- `0xF322` is een percentage van de grens in `0xF30C`, niet van het vermogen op de typeplaat. Lees die dus eerst.
- De exportgrens staat op `0xE000` tot en met `0xE002` en werkt via de extra meter *(nagelezen in code van evcc)*.
- De dynamische waarde wordt niet bewaard. Home Assistant waarschuwt dat andere instellingen in flashgeheugen staan en niet elke paar minuten geschreven mogen worden.
- Rechtstreeks verbinden kan maar één programma tegelijk. SolarEdge ondersteunt dit alleen via de netwerkkabel, niet via wifi. Sommige gidsen beweren het tegendeel.
- 's Nachts kan de verbinding weg zijn. Dat is geen storing.
- **Verbreekt de omvormer de verbinding?** Sinds firmware 4.25.15 (zomer 2026) melden meerdere eigenaren dat Modbus wegvalt. Bij twee hielp het om Modbus TCP uit en weer aan te zetten, bij één niet. Een oorzaak is niet bevestigd. Schrijf dus de firmwareversie op en probeer dit eerst.
- **De cloud als alternatief:** de oude cloudverbinding van SolarEdge is op 3 november 2026 gestopt. De nieuwe werkt met een aanmelding van de eigenaar, werkt ongeveer elk kwartier bij en is volgens de gevonden bronnen alleen om te lezen. Goed genoeg voor dagtotalen, te traag om op te sturen.
- Opdrachten kunnen ook worden teruggedraaid. Gebruikers noemen als mogelijke oorzaken ontbrekende rechten en deelname aan een regeldienst.

**Voorbeelden:** [Solaredge-PV-Export-Limiter](https://github.com/dennisveenhof/Solaredge-PV-Export-Limiter) (MIT) doet precies het beoogde scenario: het verbruik van de P1 lezen en elke tien seconden de omvormer bijstellen, met een stand voor negatieve prijzen. De pagina noemt geen geteste modellen. [ha-solaredge-modbus-control](https://github.com/cnapagoda/ha-solaredge-modbus-control) (MIT) doet precies de tijdelijke grens met terugval na 120 seconden, maar is volgens de maker alleen met een nagebootste omvormer getest. [solaredge-modbus-multi](https://github.com/WillCodeForCats/solaredge-modbus-multi) is ouder en breder gebruikt.

**Grenzen:** een exportgrens kan onderdeel zijn van een afspraak met de netbeheerder. WattF verandert die nooit.

**Loont het?** Alleen bij echt negatieve prijzen, en alleen als terugleveren dan geld kost. Tot en met 31 december 2026 vangt salderen dat meestal op. Vanaf 1 januari 2027 niet meer. ANWB Energie schrijft dat je dan de prijs van dat uur krijgt en dat die negatief kan zijn.

**Bronnen:** [technische notitie Modbus](https://knowledge-center.solaredge.com/sites/kc/files/sunspec-implementation-technical-note.pdf), [notitie over vermogensregeling](https://community.symcon.de/uploads/short-url/aoAU2uHIM0j31NazUuXbUHxi9tE.pdf), [notitie over instellingen en meter](https://knowledge-center.solaredge.com/sites/kc/files/application_note_power_control_configuration.pdf), [Home Assistant](https://www.home-assistant.io/integrations/solaredge_modbus/), [meldingen over 4.25.15](https://github.com/WillCodeForCats/solaredge-modbus-multi/discussions/1200), [teruggedraaide opdrachten](https://github.com/binsentsu/home-assistant-solaredge-modbus/issues/232), [einde van de oude cloudverbinding](https://andylittle.net/blog/2026/solaredge-api-v1-retirement-local-modbus/), [gids negatieve prijzen](https://doe-duurzaam.nl/artikel/solaredge-eerste-merk-omvormers-die-terugleveren-stopt-bij-negatieve-prijzen/), [Rijksoverheid over salderen](https://www.rijksoverheid.nl/themas/klimaat-milieu-en-natuur/energie-thuis/salderingsregeling), [ANWB Energie](https://www.anwb.nl/energie/dynamisch-energiecontract-zonnepanelen).

## HomeWizard P1-meter

**App:** HomeWizard Energy. Bedient niets, maar is de basis onder alles: zonder deze meter weet WattF niet of er zon over is.

- Versie 2 van de lokale verbinding is versleuteld, vraagt een sleutel (knop op de meter indrukken, binnen 30 seconden) en kan metingen vanzelf doorsturen.
- Ook voor de meetstekker is versie 2 er, nog als proef. HomeWizard [ontwikkelt versie 1 niet meer door](https://api-documentation.homewizard.com/docs/changelog/) en gaat hem ooit verwijderen, zonder datum.
- WattF kan met de doorgestuurde metingen controleren of een opdracht effect had: gaat de vaatwasser aan, dan moet het verbruik stijgen.

**Bestaat al:** de HomeWizard-app kan Home Connect-apparaten starten op zon of op het goedkoopste uur. Zon en prijs combineren kan daar volgens de [Consumentenbond](https://www.consumentenbond.nl/vaatwasser/start-slimme-bosch-siemens-apparaten-met-homewizard) niet. Dat is precies waar WattF iets toevoegt. Voor deze taken noemt HomeWizard het abonnement [Energy+](https://www.homewizard.com/energy-plus/) van € 0,99 per maand, al heten ze op een andere pagina gratis.

## Bosch-vaatwasser

**App:** Home Connect.

### Wegen

| Weg | Voor | Tegen |
|---|---|---|
| **Officiële Home Connect-API** | Ondersteund, werkt met een gewoon account, starttijd achteraf verschuiven kan | Via internet, 1000 verzoeken per dag |
| **Lokaal via onofficiële projecten** | Geen internet nodig na het koppelen | Niet door Bosch ondersteund. Uitgesteld starten geeft nog fouten bij sommige apparaten, en de machine accepteert één lokale verbinding |
| **Matter** | Zou lokaal en officieel zijn | Home Connect begint met koelkasten en noemt geen vaatwassers. De meeste bestaande apparaten krijgen het niet |

**Keuze:** de officiële API. De lokale projecten ([homeconnect_local_hass](https://github.com/chris-mc1/homeconnect_local_hass), [openHAB Home Connect Direct](https://www.openhab.org/addons/bindings/homeconnectdirect/)) zijn een goede tweede stap als je helemaal zonder cloud wilt.

### Zo werkt het

1. Je ruimt in, sluit de deur en drukt op *Start op afstand*.
2. WattF vraagt hoe laat hij klaar moet zijn en toont: nu, straks, vannacht, met bedragen.
3. WattF start het programma met een uitstel in seconden (`StartInRelative`, tot bijna 24 uur). De machine telt zelf af, dus het gaat door als WattF of internet uitvalt *(afgeleid)*. Het uitstel hoort in de startopdracht: los instellen bij het kiezen van een programma [wordt geweigerd](https://github.com/home-assistant/core/issues/153174).
4. Verandert het plan, dan schuift WattF de starttijd op zolang het programma niet loopt. Een ontwikkelaar heeft dat op een Neff-machine laten werken.

### Grenzen

- *Start op afstand* heeft twee standen. Bij **handmatig** druk je elke keer op de knop, en gaat hij uit zodra de deur opengaat. Bij **permanent** staat hij altijd aan. Handmatig is beter: het indrukken betekent "hij is vol en mag". Bij permanent kan een automatisme een lege of halfvolle machine starten.
- *Start op afstand* vervalt meestal vanzelf na 24 uur, volgens de documentatie. WattF moet dus melden als de toestemming weg is, en niet aannemen dat gisteren nog geldt.
- Stond er op de machine nog een uitgestelde start, dan neemt een start zonder starttijd dat uitstel over. Dat bleek op een echte machine. WattF stuurt daarom altijd een uitstel mee, ook als het nul is.
- Een start wordt geweigerd als er al een programma actief is. WattF controleert ook of niemand op dat moment de machine bedient *(nagelezen in code)*.
- De maximale wachttijd verschilt per machine. WattF vraagt die op en neemt 24 uur niet aan.
- Vijf starts en vijf stops per minuut, vijftig verzoeken per minuut en gemiddeld tien per seconde. Tien fouten achter elkaar blokkeren tien minuten. WattF probeert dus nooit blind opnieuw.
- Standaard vraagt WattF alleen leesrechten. Voor starten is het extra recht `Dishwasher-Control` nodig en moet je opnieuw inloggen. Met hetzelfde recht kan WattF een programma stoppen of een uitgestelde start afzeggen (`DELETE …/programs/active`), zo doet [homebridge-homeconnect](https://github.com/thoukydides/homebridge-homeconnect/blob/master/src/homeconnect-device.ts) het ook. *Start op afstand* is daarvoor niet nodig, bediening op afstand moet wel aanstaan *(nagelezen in code)*.
- **'s Nachts:** dezelfde brandweerzone die bij de droger wordt genoemd, raadt ook af de vaatwasser 's nachts zonder toezicht te laten draaien. Nachtstarts zijn dus een keuze van de bewoner. WattF zet ze niet vanzelf aan.
- Bosch raadt uitstel af bij vloeibaar afwasmiddel, omdat het kan weglekken.
- Stand luisteren kan met een open verbinding. Het openen telt als één verzoek, de berichten daarna tellen niet mee. Dat is beter dan elke vier minuten vragen, zoals WattF nu doet.

**Wat een beurt gebruikt:** bij een vergelijkbaar model geeft Bosch 0,54 kWh voor Eco 50° (4:55 uur), 0,68 tot 1,30 voor Auto, 0,80 voor Stil en 1,05 voor Express 60°. Bij € 0,30 prijsverschil scheelt wachten met Eco dus ongeveer € 0,16 *(afgeleid)*. Van Express naar Eco gaan scheelt op elk uur ongeveer de helft.

**Bestaat al:** *Smart Start* in de Home Connect-app kiest zelf het goedkoopste moment bij een dynamisch contract of piek- en daltarief. Bosch noemt niet welke leveranciers werken.

**Bronnen:** [Home Connect: grenzen](https://api-docs.home-connect.com/), [programma's en opties](https://api-docs.home-connect.com/programs-and-options#dishwasher), [aanmelden en rechten](https://api-docs.home-connect.com/authorization/), [start op afstand](https://www.home-connect.com/me/en/inspiration/how-to-use-the-app/dishwasher-remote-start), [Matter](https://www.home-connect.com/global/help-support/matter_1), [Smart Start](https://www.bosch-home.nl/bosch-ontdekken/bosch-innovaties/smartstart), [verbruik per programma](https://media3.bosch-home.com/Documents/9001883631_A.pdf), [handleiding van een ander model](https://media3.bosch-home.com/Documents/9001993603_B.pdf), [starttijd verschoven op een Neff](https://tomasmcguinness.com/2025/09/21/using-home-connect-api-to-control-my-neff-dishwasher/).

## Miele-wasmachine en -droger, niet slim

**App:** geen. Miele@home werkt alleen op modellen met wifi of een insteekmodule.

- **Op afstand starten kan niet.** Er is geen verbinding en het indrukken van de startknop blijft nodig.
- **Een schakelstekker is geen oplossing.** In twee handleidingen van Miele-warmtepompdrogers ([1](https://media.miele.com/downloads/d7/04/01_C7F13838F8D91FE095B5802E4F48D704.pdf), [2](https://media.miele.com/downloads/94/6a/00_C7F138388DEE1FD0A2947105B7F7946A.pdf)) staat dat hij niet op een schakelbaar stopcontact mag, zoals een tijdschakelaar of piekbeveiliging. De tweede noemt brandgevaar als reden. Ook waarschuwt Miele voor zelfontbranding als een programma stopt vóór het afkoelen. Kijk dit na in de handleiding van je eigen model.
- Bij wasmachines stond het verbod niet in de drie handleidingen die we bekeken. Die waren wel ingekort, dus het kan gemist zijn.
- **SmartStart is geen uitweg.** Miele heeft een functie waarbij de machine op een signaal van bijvoorbeeld de energieleverancier wacht. Volgens [een handleiding](https://www.manualslib.com/manual/3436566/Miele-Web-385.html?page=82) verschijnt die alleen op machines die met Miele@home kunnen werken. Een machine zonder die verbinding heeft hem dus niet.
- **Meten** kan het veiligst zonder schakelaar ertussen: met een vaste meter in de meterkast, of door het verloop op de P1-meter te herkennen. Een meetstekker met de schakelaar vergrendeld op "aan" is een grijs gebied. De HomeWizard-stekker mag 3.680 W kort en 2.760 W langdurig aan.
- **Wat wel goed werkt:** Miele-modellen hebben vaak zelf een startuitstel, bij een bekeken wasmachine tot 24 uur. WattF zegt dan bijvoorbeeld: "Zet het uitstel op 5 uur, dat scheelt € 0,22." Jij drukt, de machine doet de rest. Zonder extra hardware en volgens de handleiding.
- [ha_washdata](https://github.com/3dg1luk43/ha_washdata) (AGPL-3.0) leert programma's herkennen aan het stroomverloop en schat de resterende tijd. Door de licentie kan WattF die code niet zomaar overnemen, het idee wel.

**Wat een beurt gebruikt**, bij vergelijkbare modellen: wassen op Eco 40-60 ongeveer 0,8 kWh bij een volle trommel, katoen 60 °C ongeveer 2,0 kWh, drogen op Eco ongeveer 1,4 kWh. Heet wassen en drogen zijn dus het verschuiven waard, kort en koud wassen nauwelijks.

**Droger 's nachts:** een [Vlaamse brandweerzone](https://brandweerwesthoek.be/preventie/brandveilig-samenleven/wonen/slapen/) raadt af om wasmachine, droger en vaatwasser 's nachts zonder toezicht te laten draaien. [Kassa](https://www.bnnvara.nl/kassa/artikelen/voorkom-woningbrand-zo-gebruik-je-elektrische-apparaten-veilig) schrijft over de droger: alleen aan als je thuis en wakker bent. WattF hoort de droger daarom standaard niet voor de nacht aan te raden, ook niet als dat het goedkoopst is.

**Was en droger samen:** [smartstart](https://github.com/alexw23/smartstart) (GPL-3.0) plant een was en de droger erna als één klus, met het overladen buiten je slaaptijd. Dat past goed bij WattF.

**Bronnen:** handleidingen [wasmachine met verbruik](https://media.miele.com/downloads/90/8f/00_C7F12828F9521FE199C6AE6B8FC7908F.pdf), [wasmachine met SmartStart](https://media.miele.com/downloads/46/d6/01_C7F13838221E1FD09BD5DB502FF746D6.pdf), [wasmachine met uitstel](https://media.miele.com/downloads/07/21/01_C7F128287CA71FE090D2AD7797820721.pdf), en de [HomeWizard-stekker](https://www.homewizard.com/energy-socket/).

## Philips Hue

**App:** Hue. Volledig lokaal via de bridge, met dezelfde sleutel als voor het uitlezen.

- Aan, uit, dimmen, kleur en scènes, per lamp of per kamer.
- Philips [raadt aan](https://developers.meethue.com/support/): hooguit tien opdrachten per seconde naar lampen en één per seconde naar groepen. Schakel een kamer dus als groep. Bij meer dan drie verzoeken tegelijk weigert de bridge, volgens de makers van [aiohue](https://pypi.org/project/aiohue/) *(nagelezen in code)*. WattF stuurt ze dus na elkaar.
- Een groep heet al "aan" als er één lamp brandt *(nagelezen in code)*. Voor "alles uit" is dat goed, voor "de hele kamer staat aan" moet WattF per lamp kijken.
- De bridge stuurt veranderingen vanzelf door, zodat WattF meteen ziet dat iemand zelf op de schakelaar drukte. Dan wint die persoon.
- Hue-lampen en Hue-stekkers melden geen verbruik. WattF schat het uit type en helderheid.
- Een Hue-stekker kan elk eenvoudig apparaat schakelen, zoals een sfeerlamp. Niet gebruiken voor zware apparaten.

**Loont het?** Weinig in euro's. Een led-lamp van 9 W die tien uur onnodig brandt kost bij € 0,30 per kWh bijna 3 cent *(afgeleid)*. Het is vooral geschikt voor bewustwording en de grap over lampen die altijd aanstaan.

## Hue Play HDMI Sync Box

**App:** Hue Sync. Lokaal, na eenmalig de knop ingedrukt houden tot het lampje groen is.

- Bedienen: synchroniseren aan of uit, video, muziek of spel, helderheid, HDMI-ingang en energiestand.
- Philips [noemt](https://www.philips-hue.com/en-us/p/hue-play-hdmi-sync-box-/046677555221) 7,3 aan en 1,5 in stand-by, vermoedelijk in watt. Het hele jaar aan laten staan kost dan ongeveer 51 kWh meer dan stand-by *(afgeleid)*.
- Voorbeeld: [homebridge-philips-hue-sync-box](https://www.npmjs.com/package/homebridge-philips-hue-sync-box) (MIT).
- Nuttig als gevolg van iets anders: tv uit, dan Sync Box naar de energiestand en de tv-lampen uit.

## LG-tv's

**App:** LG ThinQ. Voor WattF is die niet nodig, de tv praat zelf op het thuisnetwerk.

- **Uitzetten zit in WattF**, standaard uit en alleen na een tik op het scherm. Koppelen staat in [meter.md](meter.md#je-lg-tvs-erbij). Het is getest met een nagebootste tv, **nog niet op een echte tv**. Aanzetten kan WattF niet.
- **Alles gaat lokaal.** WattF praat rechtstreeks met de tv op het thuisnetwerk, zonder LG-account of ThinQ. De tv heeft daar geen internet voor nodig. Laat je router de tv helemaal niet op het thuisnetwerk toe, dan kan WattF er ook niet bij.
- **De opdracht om uit te zetten kan een tv in stand-by juist aanzetten.** De makers van [aiowebostv](https://pypi.org/project/aiowebostv/), dat Home Assistant gebruikt, en van [bscpylgtv](https://pypi.org/project/bscpylgtv/) beveiligen daar uitdrukkelijk tegen *(nagelezen in code)*. WattF leest daarom vlak voor het versturen de stand, en stuurt alleen iets als de tv zegt dat hij aan is. Is de stand onbekend, dan stuurt WattF niets.
- **Rechten:** WattF vroeg bij het koppelen al het recht `CONTROL_POWER` *(nagelezen in de code van lgtv2)*. Een bestaande koppeling zou dus genoeg moeten zijn. Weigert de tv toch, dan vraagt het scherm om hem opnieuw te koppelen.
- **Gelukt** staat er pas als de tv zelf stand-by of uit meldt, of na de opdracht van het netwerk verdwijnt. Elke opdracht gaat één keer weg.
- **Uitzetten, beeld uit met geluid aan, energiestand en helderheid** kunnen lokaal na één keer toestemming geven op de tv. Beeld uit is de slimste besparing bij radio of muziek.
- **Aanzetten** gaat met een wekbericht. Dat werkt alleen als *Inschakelen via wifi* aanstaat, en vaak ook *Quick Start+*. Die laatste houdt de tv half wakker. Eén eigenaar van een C2 mat 8 tot 12 W in stand-by, zowel met als zonder die standen, en minder dan 1 W na een fabrieksreset. Wat de stand zelf kost is dus niet bewezen. Meet het stand-byverbruik na voordat je hem aanzet alleen voor WattF.
- **Koppelproblemen in 2026:** op webOS 26 weigerden tv's de oude manier van koppelen, met de melding dat het certificaat geblokkeerd is. Home Assistant loste dat in augustus grotendeels op. De gevonden lijsten met updates beginnen bij modellen uit 2022, dus tv's uit 2020 en 2021 lijken niet geraakt. Dat LG die zeker overslaat, is niet bevestigd.
- WattF gebruikt `lgtv2` 2.1.1. Die probeert bij deze melding vanzelf een aanmelding zonder certificaat. Dat staat in de broncode, het is niet op een tv getest.

**Bronnen:** [documentatie van lgtv2](https://github.com/hobbyquaker/lgtv2), die uitzetten en wekken op een OLED uit 2021 (webOS 6) heeft gemeten, [webos-plus](https://github.com/eftalor/webos-plus) (MIT), [koppelprobleem webOS 26](https://github.com/home-assistant/core/issues/172703), [stand-bymeting](https://choice.community/t/lg-c2-oled-high-power-consumption-in-standby/31045).

## Apple TV

**App:** geen aparte app, wel Woning en de afstandsbediening op de iPhone.

- Apple biedt geen openbare verbinding. [pyatv](https://pyatv.dev) heeft het protocol nagemaakt en zit in Home Assistant. Koppelen gaat met een code op de tv.
- Wekken en slaapstand werkten na tvOS 26 een tijd niet. Dat is opgelost in [pyatv 0.18, dat sinds Home Assistant 2026.7 meekomt](https://github.com/pszypowicz/ha-pyatv-tvos26-companion).
- "Uit" is niet altijd uit: speelt de Apple TV muziek op HomePods, dan [meldt hij zich als uit](https://github.com/home-assistant/core/issues/188282). Gebruik deze stand dus niet als bewijs dat er niemand is.
- Er is een Node-versie, [node-appletv-remote](https://github.com/energee/node-appletv-remote) (MIT), maar die is heel jong.

**Keuze:** via Home Assistant, of helemaal niet. Apple [meet](https://www.apple.com/nz/environment/pdf/products/appletv/Apple_TV_4K_PER_Oct2022.pdf) 0,5 W in slaapstand en 2,3 tot 2,5 W bij 4K-films, en hij gaat na 15 minuten vanzelf slapen. Hij hoort in WattF als signaal, niet als besparing.

## PlayStation 5

**App:** PS App.

- **Status** is lokaal te lezen zonder koppeling.
- **Ruststand en wekken** kan lokaal na één keer koppelen: op de PS5 bij *Remote Play* een code opvragen. Daarnaast is een PlayStation-account-ID nodig.
- Wekken werkt alleen vanuit ruststand, en alleen als *Met internet verbonden blijven* en *Inschakelen via netwerk* aanstaan.
- Voorbeelden: [playactor](https://github.com/dhleong/playactor) (ISC, Node, past bij WattF) en [playstation-5](https://github.com/SH1FT-W/playstation-5) voor Home Assistant (GPL-3.0).

**Loont het?** Sony [meet](https://www.playstation.com/en-no/legal/ecodesign/) ongeveer 200 tot 217 W tijdens spelen, 42 tot 47 W in het hoofdmenu, 3 tot 5 W in ruststand met alles aan en 0,5 W in de zuinige stand. Een vergeten PS5 in het menu kost per nacht van acht uur ongeveer 0,36 kWh. Maar Sony zet hem standaard zelf na 20 minuten uit.

**Grenzen:** nooit uitzetten tijdens een spel, download of update. Lokaal is niet te zien wat er draait, dus altijd eerst vragen op het scherm. Nooit de stroom eraf halen.

## Gamingcomputer en laptops

- **Slaapstand:** er moet iets op de pc draaien dat de opdracht uitvoert. [HASS.Agent](https://hass-agent.com/) bestaat voor Windows met Home Assistant. Voor WattF alleen volstaat een klein eigen programma dat één ding mag: slapen.
- **Wekken:** Wake-on-LAN, mits aangezet in de pc en liefst met netwerkkabel.
- **Simpelste besparing:** Windows zelf na een kwartier laten slapen. Daar is geen koppeling voor nodig.
- **Laptops** horen er niet in. WattF kan hooguit zeggen dat dit een goed moment is om op te laden.
- Nooit via een stekker uitschakelen: dat kan bestanden beschadigen.

## Philips-airfryer

De modellen zonder wifi, zoals de Premium XXL met Smart Sensing, noemen wel een app (HomeID), maar die geeft recepten. Het [gegevensblad](https://www.documents.philips.com/assets/20220429/5a88e2f6a0b641fbbcdeae8600c67e40.pdf) noemt geen verbinding.

- WattF kan hem niet bedienen, en hoort dat ook niet te doen: 2.225 W hitte zonder iemand erbij.
- Wel nuttig als advies. Twintig minuten vol vermogen is hooguit 0,74 kWh, dus op een piekuur van € 1,00 ongeveer € 0,74 en op een gewoon uur van € 0,25 ongeveer € 0,19 *(afgeleid)*. Bij zulke pieken is het verschil echt voelbaar.

## Oude tv zonder updates

Blijft van het netwerk. Een gewone stekker met knop of een schakelstekker is hier prima: weinig vermogen en er kan niets stuk. Alleen als hij merkbaar stand-byverbruik heeft.

## FRITZ!Box

Geen apparaat om te bedienen, wel handig:

- Hij kan melden welke telefoons thuis zijn. Daarmee kan WattF schatten of er iemand is, zonder extra sensoren. Volledig betrouwbaar is het niet: een gebruiker zag vertrokken telefoons [kort weer als aanwezig](https://community.openhab.org/t/avm-fritzbox-tr-064-binding-unreliable-presence-detection/12225). Gebruik het dus nooit als enige reden om iets te starten. Dit is gevoelige informatie en hoort alleen aan te staan als alle bewoners dat goedvinden.
- FRITZ!-stekkers kunnen schakelen en meten via de FRITZ!Box, als die er ooit komen.
- WattF verandert nooit iets aan de router.

## Dit bestaat al als geheel

| Project | Wat het doet | Wat WattF ervan leert |
|---|---|---|
| [HomeWizard Energy](https://www.homewizard.com/home-connect/) | Start Bosch-apparaten op zon of prijs | Een tijdvenster en een programma is genoeg uitleg voor de gebruiker |
| [DAO, day-ahead](https://github.com/corneel27/day-ahead) | Nederlands. Rekent per uur het beste plan uit voor boiler, warmtepomp, machines en batterij, via Home Assistant | Rekenen en schakelen gescheiden houden. Krachtig, maar veel instellen |
| [EMHASS](https://github.com/davidusb-geek/emhass) (MIT) | Rekent een dagplan uit met zonverwachting | Idem |
| [evcc](https://github.com/evcc-io/evcc) | Vooral laadpalen, ook warmtepompen en slimme schakelaars. Een deel vraagt een sponsorbijdrage | Een klein scherm met één duidelijke stand per apparaat |
| [Power by the Hour](https://community.homey.app/t/app-pro-power-by-the-hour-your-free-energy-management-system-on-homey-it-measures-predicts-plans-and-controls/20535) | Voor Homey. Meet, voorspelt en plant apparaten | Leert de zonopbrengst zelf, zonder gegevens over het dak |
| [watt-window](https://github.com/olig89/watt-window) (MIT) | Zoekt goedkope blokken van 1, 2 en 4 uur en schakelt niets | Een blok verschuift niet meer zodra het begonnen is, dat geeft rust |
| [Tibber](https://tibber.com/nl/warmteregeling) | Stuurt verwarming op prijs. Daikin staat er niet tussen | Comfort als belofte: nooit meer dan een paar graden afwijken |

Geen van deze projecten combineert precies wat WattF wil: één muurscherm, bedragen in euro's en de vraag of wachten het ongemak waard is. Dat is een indruk uit deze lijst, geen bewijs dat het nergens bestaat.

## Voorgestelde volgorde

1. **Vaatwasser uitgesteld starten.** Officieel ondersteund, veilig en meteen zichtbaar in euro's.
2. **Lampen en Sync Box.** Lokaal en onschuldig, goed om bevestiging en handmatig ingrijpen mee te testen.
3. **Boiler** tussen een vaste onder- en bovengrens, via Onecta. Waarschijnlijk de grootste besparing die automatisch kan.
4. **Airco** via dezelfde Onecta-koppeling.
5. **Tv, PS5 en pc** alleen uitzetten, na een vraag op het scherm.
6. **Verwarming** met kleine verschuivingen, pas na een paar weken meten.
7. **Omvormer** als laatste, en alleen als de eigen functie van SolarEdge niet voldoet.

## Wat van buitenaf niet te zien is

Dit kan alleen in huis worden vastgesteld. Per punt staat waarom het ertoe doet.

| Wat | Waar je het vindt | Waarom |
|---|---|---|
| Firmware van het bedienpaneel | Bedienpaneel, informatie | 7.8.0 of hoger is nodig voor de HomeHub |
| Hoe de boiler is ingesteld: nawarmen of schema | Bedienpaneel, *Tank*, of na het koppelen via Onecta | Bij een schema kan WattF de temperatuur waarschijnlijk niet aanpassen |
| Wifi-deel en firmware van de airco | Onecta, gegevens van de gateway | Bepaalt lokaal of cloud |
| Firmware van de omvormer | mySolarEdge of het scherm | 4.25.15 past bij wegvallende verbindingen |
| Of er een extra SolarEdge-meter zit | Meterkast | Nodig voor een exportgrens |
| Handleiding van je eigen Miele-machines | miele.nl, op typenummer | Schakelbaar stopcontact, startuitstel |
| Stand-byverbruik van de tv's | Meetstekker, een nacht lang | Laat zien of de stand-by van de tv geld kost |

## Wat niet gelukt is

- [Discussie 683](https://github.com/WillCodeForCats/solaredge-modbus-multi/discussions/683) over slijtage van het geheugen in de omvormer was na meerdere pogingen niet te openen. Dat punt rust op de waarschuwing van Home Assistant.
- Een [gids over alle manieren om SolarEdge uit te zetten](https://degroenenerds.nl/artikel/je-solaredge-omvormer-slim-uitzetten-via-modbus-of-een-app/) gaf bij de laatste controle een foutmelding. Er rust geen bewering meer op.
## Wat is nagelezen, en hoe

Code van een ander project bewijst hoe dat project het doet, niet dat het op jouw apparaat werkt.

| Apparaat | Nagelezen in broncode of testgegevens | Alleen via gerichte uittreksels van de bronpagina |
|---|---|---|
| Vaatwasser | `aiohomeconnect` 0.43 en de Homebridge-koppeling: adressen, startvoorwaarden, rechten. `homeconnect-websocket`: de lokale weg | Aantallen verzoeken, uitstel, vervallen na 24 uur |
| Daikin via Onecta | `daikin-controller-cloud`: adressen, controle op alleen lezen, wachten bij blokkade. Acht bewaarde antwoorden van Altherma's en vijf van airco's | 200 verzoeken per dag, legionella, modellenlijst |
| Daikin HomeHub | Sjablonen van evcc: slimme stand en vermogensgrens | Overige registers |
| Hue en Sync Box | `aiohue` 4.9 en `aiohuesyncbox` 0.1: aan, uit, groepen, scènes, energiestand | Tien en één opdracht per seconde |
| SolarEdge | Sjablonen van evcc: `0xF001`, `0xF100`, `0xE000` tot en met `0xE002` | `0xF142`, `0xF300` tot en met `0xF322`, één verbinding, twee minuten |
| HomeWizard | `python-homewizard-energy` 10.5: versie 2, schakelen en vergrendelen | Einde van versie 1, sleutel binnen 30 seconden |
| LG, PS5, Apple TV | `lgtv2` 2.1, `playactor`, `pyatv`: uitzetten en wekken | Verbruik in stand-by |

De bronpagina's zelf zijn vanuit deze omgeving niet woordelijk op te halen. Vergelijk de waarden in de laatste kolom daarom nog één keer met de bron voordat WattF een echt apparaat bedient. Voor de vaatwasser is dat deels gedaan: inloggen, lezen, starten en het uitstel wijzigen werkten op een echte machine.
