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
| Heel af en toe vliegt er een ruimteschip voorbij, van dichtbij te bekijken | Gebouwd met een eigen ontwerp, de Zwaluw |
| Bijzondere verschijnselen (samenstand, verduistering, vallende sterren) ook vanuit de ruimte bekijken | Open, de gewenste volgende stap |
| Vallende sterren in de getekende lucht op Nu | Open, idee is goed ontvangen |
| Noorderlicht in de getekende lucht | Open, idee is goed ontvangen |
| Door de tijd schuiven | Open, voorstel van Claude |
| De hemel boven je hoofd, van daaruit uitzoomen naar het zonnestelsel | Open, voorstel van Claude |

Nog te beantwoorden door de gebruiker: mag het beeldje er op elke heldere avond staan, zoals nu, of alleen als er iets bijzonders is?

Niets mag de 3D-weergave storen: een witte balk met keuzes erboven werd afgekeurd als lelijk. Knoppen zijn klein, donker en doorzichtig.

Regels voor het ontwerp: Nederlands, korte zinnen, niets uitleggen wat vanzelf spreekt, niets op Nu dat van de kosten afleidt. Diep zwart, echte beelden, zonlicht van de goede kant. Verzin geen feiten: zeg op het scherm wat echt is en wat is aangepast.

## Wat er staat

| Bestand | Wat het doet |
| --- | --- |
| `shared/heavens.ts` | Rekent uit wat er nu te zien is en kiest één onderwerp: `heavensAt(ms)`. Geen internet of adres nodig, het rekent met het midden van Nederland |
| `web/src/Heavens.tsx` | Het beeldje op Nu (`HeavenSign`), wanneer het er mag staan (`heavensNow`), en de keuze tussen het zonnestelsel en het platte scherm (`Gaze`) |
| `web/src/Globe.tsx` | Tekent een kleine bol uit een echte kaart, zonder 3D |
| `web/src/SolarSystem.tsx` | Het scherm om het zonnestelsel heen: teksten, knoppen, de rij planeten |
| `web/src/space/space.ts` | Het zonnestelsel zelf: `openSpace({ canvas, names, date, start, … })` geeft `fly`, `salute` en `stop` |
| `web/src/space/bodies.ts` | Teksten, feiten, maten en plekken op het oppervlak |
| `web/src/space/shaders.ts`, `ship.ts` | Licht en oppervlak, en het zelfgetekende schip |
| `preview/sky/` | Klikbaar voorbeeld met zeven echte avonden: `npm run preview:sky`, resultaat in `dist-preview/` |
| `tests/heavens.test.ts`, `tests/space.test.ts`, `e2e/space.spec.ts` | Tests |

Volgorde 's nachts: maansverduistering, vallende sterren, volle maan, samenstand, Mercurius, beste planeet. Overdag alleen de zon, en alleen bij een verduistering, zonnewende, equinox, perihelium of aphelium. Bij bewolking of slecht weer staat er niets.

Het zonnestelsel krijgt een moment mee (`date`), dus een andere tijd of een verschijnsel tonen past in dezelfde opzet. Verduisteringen en vallende sterren openen nu nog het platte scherm; die keuze zit in `Gaze`.

De Zwaluw, een eigen ontwerp, komt in ongeveer één op de vijftien bezoeken langs; tik hem dan aan om erheen te vliegen. Drie snelle tikken op de titel "Zonnestelsel van nu" brengen je er meteen. Je kunt eromheen draaien en inzoomen op het deel onder je vinger. Ga je weg, dan draait hij om en verdwijnt met een flits. Alles is in code getekend (`ship.ts`). Neem geen bestaand schip, model of beeld over.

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
- Sterren: d3-celestial, © Olaf Frohn, BSD 3-Clause.
- Data van zwermen: kalender 2027 van de International Meteor Organization. In augustus zijn het de Perseïden, de Leoniden vallen in november.
- Noorderlicht: nog geen bron gekozen. De ruimteweerdienst van NOAA is een kandidaat; zoek uit vanaf welke sterkte het in Nederland echt te zien is.

## Vaste regel

Geen enkel gevoelig gegeven op Git: geen schermafbeeldingen, meetwaarden, namen (ook niet van kamers of lampen), woonplaats, adressen, IP-adressen, serienummers, sleutels of apparaatlijsten van een echt huis. Dat geldt voor code, tests, documentatie, beelden, commitberichten en pull requests. Controleer elke wijziging voordat je haar pusht. Bedien nooit echte apparaten; bouw en test met de voorbeeldwoning. Samenvoegen met `main` gebeurt alleen na een ja van de gebruiker.
