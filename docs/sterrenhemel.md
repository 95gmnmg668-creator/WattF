# Sterrenhemel en zonnestelsel

Overdracht voor wie hieraan verder bouwt. Het doel is een complete astronomie-app die als onderdeel van WattF werkt.

## WattF in het kort

WattF is een open source scherm (MIT) voor een kleine tablet aan de muur, en dezelfde app past op een telefoon. Het laat zien wat stroom nu kost en wanneer je beter kunt wachten. Een kleine computer in huis draait de server. Het hoofdscherm heet Nu: een prijsklok voor een getekend huis in een landschap, met de lucht van het echte weer.

## Wensen van de gebruiker

| Wens | Stand |
| --- | --- |
| Interessante hemelverschijnselen op Nu, heel minimaal, en alleen als ze er zijn | Gebouwd |
| Geen regel tekst op Nu ("echt totaal niet subtiel"), maar een kleine realistische afbeelding zonder woorden | Gebouwd en goedgekeurd |
| Een tik opent een gedetailleerd scherm | Gebouwd en goedgekeurd |
| Een zonnestelsel waarin je vloeiend inzoomt, details erbij krijgt en op planeten tikt, "visueel echt fantastisch" | Gebouwd en goedgekeurd: "fantastisch" |
| De sfeer van de oude BBC-app Wonders of the Universe, met de mogelijkheden van nu | Alleen als inspiratie, geen beeld of tekst overnemen |
| Bijzondere verschijnselen ook vanuit de ruimte bekijken | Gebouwd in de kalender: elk verschijnsel dat vaker terugkomt heeft een uitleg in het zonnestelsel |
| Een kalender van wat eraan komt, met voorbeelden van alle verschijnselen en uitleg in het zonnestelsel; zeldzame alleen kort, met een link | Gebouwd, nog geen reactie |
| Vallende sterren in de getekende lucht op Nu | Open, idee is goed ontvangen |
| Noorderlicht in de getekende lucht | Open, idee is goed ontvangen |
| Door de tijd schuiven | Open, voorstel van Claude |
| De hemel boven je hoofd, van daaruit uitzoomen naar het zonnestelsel | Gebouwd, nog geen reactie |
| Sterrenbeelden | Twaalf bekende gebouwd, nog geen reactie. Er omheen vliegen (Orion valt uiteen) is open: daarvoor zijn afstanden van sterren nodig |
| Alle planeten in de rij, in de volgorde vanaf de zon, met onder de naam of ze nu boven de horizon staan of wanneer ze opkomen | Gebouwd; op verzoek niet meer doorzichtig |
| Nevels en sterrenstelsels, uit te klappen achter een stapeltje aan het eind van de rij | Gebouwd als "Ver weg". Orion, Krab, Ring, Helix en de Zuilen van de Schepping met scherpe foto's van Hubble en ESO, die de gebruiker aanleverde. Een scherpere foto ligt op zijn echte plek over de ruimere (`layers` in `far.ts`) |
| Pluto, zwart gat | Open, voorstellen van Claude |

Nog te beantwoorden door de gebruiker: mag het beeldje er op elke heldere avond staan, zoals nu, of alleen als er iets bijzonders is?

Niets mag de 3D-weergave storen: een witte balk met keuzes erboven werd afgekeurd als lelijk. Knoppen zijn klein, donker en doorzichtig.

Regels voor het ontwerp: Nederlands, korte zinnen, niets uitleggen wat vanzelf spreekt, niets op Nu dat van de kosten afleidt. Diep zwart, echte beelden, zonlicht van de goede kant. Verzin geen feiten: zeg op het scherm wat echt is en wat is aangepast.

## Wat er staat

| Bestand | Wat het doet |
| --- | --- |
| `shared/heavens.ts` | Rekent uit wat er nu te zien is en kiest één onderwerp: `heavensAt(ms)`. Geen internet of adres nodig, het rekent met het midden van Nederland |
| `web/src/Heavens.tsx` | Het knopje op Nu (`HeavenSign`), het paneel (`HeavenPanel`), wanneer het er mag staan (`heavensNow`), en de keuze tussen het zonnestelsel en het platte scherm (`Gaze`) |
| `web/src/space/overhead.ts` | De hemel boven je hoofd: lucht, horizon, sterren, maan, planeten en sterrenbeelden |
| `web/src/space/far.ts` | Nevels en sterrenstelsels: teksten, plek aan de hemel en naamsvermelding |
| `web/src/space/constellations.ts` | Namen en teksten van twaalf sterrenbeelden |
| `web/src/Globe.tsx` | Tekent een kleine bol uit een echte kaart, zonder 3D |
| `web/src/SolarSystem.tsx` | Het scherm om het zonnestelsel heen: teksten, knoppen, de rij planeten |
| `web/src/space/space.ts` | Het zonnestelsel zelf: `openSpace({ canvas, names, date, start, … })` geeft `fly` en `stop` |
| `web/src/space/bodies.ts` | Teksten, feiten, maten en plekken op het oppervlak |
| `shared/almanac.ts`, `shared/showers.ts` | Wat er het komende jaar te zien is, met de beste nacht en uren; de lijst met zeldzame verschijnselen |
| `web/src/Almanac.tsx`, `web/src/Story.tsx` | De kalender, en één verschijnsel met uitleg en tijdbalk |
| `web/src/space/story.ts` | De uitleg in 3D: per soort een klein toneel dat met de tijd meebeweegt |
| `web/src/fromHere.ts`, `web/src/stories.ts` | Het ronde venster met wat je vanaf hier ziet, en de woorden |
| `web/src/space/shaders.ts` | Licht en oppervlak |
| `preview/sky/` | Klikbaar voorbeeld met een gewone dag en zeven echte avonden: `npm run preview:sky`, resultaat in `dist-preview/` |
| `tests/heavens.test.ts`, `tests/space.test.ts`, `e2e/space.spec.ts` | Tests |

Volgorde 's nachts: maansverduistering, vallende sterren, volle maan, samenstand, Mercurius, beste planeet. Overdag alleen de zon, en alleen bij een verduistering, zonnewende, equinox, perihelium of aphelium. Bij bewolking of slecht weer staat er geen beeldje.

De hemel is er altijd, ook overdag en bij bewolking. Onder de knopjes voor vragen en het weer staat een rond knopje met een planeet als icoon. Is er echt iets bijzonders, dan staat daar het beeldje in, met een ring van licht eromheen. Een heldere planeet staat er weken achter elkaar en telt niet als bijzonder (`ordinary`). Dan blijft het gewone icoon staan. `skyAbove(ms)` kiest dan waar je naar kijkt. Dat is het bijzondere als dat er is, overdag anders de zon, en 's nachts anders de hoogste planeet of de maan.

Een tik op het knopje opent een paneel op de plek van de tip, met wat er nu te zien is en tot hoe laat. Vanaf daar ga je met "Bekijk de hemel" naar de hemel boven je hoofd. Het huis op Nu is het vertrekpunt: de klok en de woorden vervagen, het landschap blijft op dezelfde plek staan en beweegt mee als je omhoogkijkt of opstijgt. Bij het sluiten kijk je weer omlaag naar het huis. Zit je in het zonnestelsel, dan duik je in bijna vier seconden steeds sneller op de aarde af, door de lucht, tot je bij het huis bent (`dive` in `space.ts`). `house.ts` maakt daarvoor een plaatje van het getekende landschap en zet het in dezelfde 3D-tekening op de horizon, dus een andere tekening in `House.tsx` komt vanzelf mee.

Bewegingen lopen in elkaar over: begint de volgende terwijl je blik nog draait, dan draait het restant vanzelf uit (`carryOn` in `space.ts`). Laat een beweging dus niet eerst stilvallen. Van daaruit stijg je op naar een planeet, of je ziet van opzij waarom een samenstand of volle maan er zo uitziet. Alles zit in één tekening, zodat de sterren op hun plek blijven als je vertrekt. De maan zie je bij aankomst vanaf de aarde, dus een volle maan is ook echt vol.

Het zonnestelsel krijgt een moment mee (`date`), dus een andere tijd of een verschijnsel tonen past in dezelfde opzet. Verduisteringen en vallende sterren openen nu nog het platte scherm; die keuze zit in `Gaze`.

De uitleg staat op een glazen kaart (`Card.tsx`). Sleep hem omlaag of tik op de bovenkant, dan blijft alleen de naam staan en krijgt het beeld de ruimte. Zo blijft hij ook bij het volgende hemellichaam. Zoom je ver in, dan gaat hij vanzelf omlaag.

Onder "Ruimtevaart" staan elf bekende toestellen, van de zon naar buiten: Parker, ISS, Artemis II, Hubble, James Webb, Roman, MRO, Juno, Cassini, Voyager 2 en Voyager 1. De gegevens staan in `craft.ts`, het laden en tekenen in `hangar.ts`; elk model wordt pas opgehaald als je erheen gaat. De Voyagers staan in hun echte richting ver buiten de planeten, ook aan te tikken als je uitzoomt. "Kijk terug naar huis" draait je achter hen, met de zon en de planeten klein in de verte. Van de andere is de plek bij hun planeet niet live.

Het ISS staat op zijn echte plek van dit moment en beweegt mee, met de aarde altijd onder. Op de kaart staat wanneer je hem zelf kunt zien vanaf de plaats bij Instellingen: hoger dan 10 graden, zelf nog in de zon, en bij jou donker. Bewolking telt niet mee. Komt hij over terwijl "Boven je hoofd" open is, dan zie je hem daar als stip. Zonder baan, of met een baan ouder dan 14 dagen, blijft het vaste beeld van eerst staan.

Bij Artemis II vlieg je het rondje om de maan van april 2026 mee, tien dagen in ruim veertig seconden (`artemis.ts`). De baan, dagen, afstanden en snelheden komen uit vluchtgegevens van NASA; de eerste vijf uur ontbreken daarin. De maan staat stil en de aarde, de maan en Orion zijn te groot, dus dicht bij de aarde en de maan loopt de getekende baan ruimer. De zon staat ten opzichte van de aarde en de maan zoals op 6 april.


## De kalender

In het paneel achter het hemelknopje opent "Binnenkort aan de hemel" drie lijsten: het komende jaar, van elke soort een voorbeeld, en zeldzaam. Alles in de eerste twee wordt op het scherm zelf berekend, zonder internet, voor het midden van het land. Wat hier onder de horizon of bij daglicht gebeurt, staat er niet in. Bewolking telt niet mee.

Een tik opent de uitleg. Die loopt één keer af, van ruim voor tot ruim na het moment, en daarna schuif je zelf door de tijd. Het gele streepje is het moment zelf. Het ronde venster toont tegelijk wat je vanaf hier ziet, uit dezelfde berekening. Per soort staat op de kaart wat in de tekening is aangepast.

| Soort | Wat je in 3D ziet |
| --- | --- |
| Vallende sterren | De aarde vliegt door een stofspoor. De baan daarvan volgt uit de richting en de snelheid van de zwerm |
| Maans- en zonsverduistering | De echte plek van de maan naast de lijn door de zon en de aarde, met de schaduw op ware breedte |
| Volle maan en supermaan | Een maand rond de aarde |
| Samenstand | De kijklijnen vanaf de aarde, bij twee of drie hemellichamen |
| Planeet op zijn mooist | De aarde haalt hem in |
| Avond- en ochtendster | De hoek met de zon |
| Seizoenen, zon dichtbij en ver weg | Een jaar rond de zon |

Zeldzame verschijnselen staan met één zin en een link in `RARITIES`. Een tekening maken we pas als er een aankomt. Vanzelf kalenders op internet nakijken is een idee en nog niet gebouwd.

## Echt en aangepast

Echt: de richting van elke planeet vanaf de zon, het zonlicht, de stand van de assen, 5.044 sterren, de plek van de Melkweg en de afstanden in de teksten. Aangepast: afstanden en maten in het beeld, en de kant van Jupiter die je ziet. De plek van de Grote Rode Vlek is dus niet die van dit moment.

## Techniek

- React 19, TypeScript en Vite, Node 22.18 of nieuwer. Geen andere stijlbibliotheek, alles staat in `web/src/style.css` in `rem`.
- three.js 0.180 wordt pas na een tik geladen (ongeveer 620 kB, 170 kB ingepakt). Houd dat zo: Nu moet licht blijven.
- De server stuurt een streng beveiligingsbeleid mee: scripts, lettertypen en verzoeken alleen van WattF zelf, beelden ook als `data:`. Een bron van buiten, zoals ruimteweer, haalt de server op (kijk in `server/adapters/` hoe het weer dat doet), nooit het scherm.
- Kleuren en code in het Engels, teksten op het scherm in het Nederlands.
- Controle: `npm run check` en `npx playwright test`.

## Past het in WattF

- Een scherm krijgt `{ heavens, date, close }` en vult het vlak van zijn ouder, met `position: absolute`. Gebruik geen vaste vensterhoogte, geen eigen `html`- of `body`-stijl en ruim bij het sluiten alles op.
- Na twee minuten zonder aanraking sluit het scherm vanzelf, want de tablet aan de muur moet terug naar de kosten.
- Bedoeld voor een iPhone en een tablet aan de muur van ongeveer 11 inch, Android of iPad. Leg niets vast op één toestel. Een traag scherm krijgt vanzelf een iets grover beeld, en zonder aanraking wordt er half zo vaak getekend.
- De scherpe kaarten zijn groot. Alleen de planeet die je bekijkt krijgt ze, na aankomst, en bij het wegvliegen worden ze opgeruimd.
- Bergen, kraters en ringen zijn gemeten. Het allerfijnste van dichtbij, en het wervelen van de wolken op Venus en de grote planeten, is getekend.
- Zonder 3D opent het platte scherm.
- Bij "minder beweging" op het toestel vallen vluchten en langzaam draaien weg.

Nog niet getest op een echte tablet, en van de versie in WattF ook niet op een echte iPhone.

## Bronnen en licenties

- Rekenwerk: astronomy-engine (MIT).
- 3D: three.js (MIT).
- Kaarten: Solar System Scope (CC BY 4.0), NASA en USGS (publiek domein) en de maan van Ruslan Kabatsayev (CC BY-SA 4.0, ook na bewerken). De naamsvermelding moet op het scherm blijven staan. Zie `web/src/planets/README.md` en `web/src/space/README.md`.
- Ruimtevaart: modellen van NASA, vrij te gebruiken met naamsvermelding; de logo's zijn eraf gehaald. Orion is zelf getekend, de baan van Artemis II komt van NASA.
- Nevels en stelsels: ESA/Hubble, ESO, NOIRLab, NASA (Roman) en Stellarium, met per foto de maker op het scherm. Zie `web/src/space/README.md`.
- Sterren: d3-celestial, © Olaf Frohn, BSD 3-Clause.
- Zwermen: richting, snelheid, aantal en piek komen uit de kalender 2027 van de International Meteor Organization. De piek hoort bij een plek van de aarde in haar baan en klopt daardoor ook in andere jaren, op een paar uur na. In augustus zijn het de Perseïden, de Leoniden vallen in november.
- Noorderlicht: nog geen bron gekozen. De ruimteweerdienst van NOAA is een kandidaat; zoek uit vanaf welke sterkte het in Nederland echt te zien is.

## Vaste regel

Geen enkel gevoelig gegeven op Git: geen schermafbeeldingen, meetwaarden, namen (ook niet van kamers of lampen), woonplaats, adressen, IP-adressen, serienummers, sleutels of apparaatlijsten van een echt huis. Dat geldt voor code, tests, documentatie, beelden, commitberichten en pull requests. Controleer elke wijziging voordat je haar pusht. Bedien nooit echte apparaten; bouw en test met de voorbeeldwoning. Samenvoegen met `main` gebeurt alleen na een ja van de gebruiker.
