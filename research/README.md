# Wat automatismes opleveren

Rekent uit wat automatismes besparen in een verzonnen huis, met echte uurprijzen en echt weer. Er wordt niets bediend en geen echt apparaat benaderd.

- `npm run research` rekent alles door (ongeveer 3 minuten) en schrijft `results.json`.
- `shared/dayplan.ts` plant een dag voor alle apparaten samen en geeft stappen: apparaat, actie, begin, einde, besparing, en of WattF of een mens het doet. Nog niet aan de app of aan apparaten gekoppeld.
- `shared/store.ts` plant dingen die warmte vasthouden, `shared/schedule.ts` plaatst apparaatbeurten, `shared/heat.ts` beschrijft boiler, huis en warmtepomp.

## Het voorbeeldhuis

5 kWp zon, boiler van 200 liter op 50 graden, 6,5 kWh warm water per dag, redelijk geïsoleerd huis op 20 graden, 5 vaatwasbeurten van 1 kWh, 4 wasbeurten van 0,8 kWh en 4 droogbeurten van 1,6 kWh per week. Periode 17 december 2025 tot en met 16 december 2026. Regels van 2027: niet meer salderen, energiebelasting € 0,107, opslag € 0,017.

## Uitkomst, euro per jaar

Zonder automatismes kost de stroom € 1.350.

| Regel | Besparing |
|---|---:|
| Boiler op het goedkoopste moment van de nacht en van de dag, eigen zon meegerekend | 104 |
| Boiler, vooruit plannen | 137 |
| Verwarming een halve graad laten schuiven, vooruit plannen | 59 |
| Vaatwasser na het eten vol, klaar om 17:00 de volgende dag | 61 |
| Vaatwasser, klaar om 07:00 | 19 |
| Was op de eigen timer, droger als je thuis bent | 31 |
| Omvormer begrenzen op eigen verbruik bij negatieve teruglevering | 22 |
| Omvormer helemaal uit bij negatieve teruglevering | 2 |
| Nachtverlaging van 2 graden | -59 |
| Alles samen, apparaten houden rekening met elkaar | 295 |
| Alles samen, elk apparaat voor zich | 287 |

De wekelijkse legionellacyclus gaat altijd door, alleen het moment verschilt. Kosten per jaar, met de warmtepomp en tussen haakjes met het elektrische element:

| Moment | Kosten |
|---|---:|
| Maandag 02:00 | 14 (38) |
| Maandag 13:00 | 7 (24) |
| Maandag 20:00 | 18 (51) |
| Goedkoopste uur van maandag | 6 (21) |
| Goedkoopste uur van de week | 2 (8) |

Het goedkoopste uur van de week is een bovengrens, want prijzen zijn hooguit anderhalve dag vooruit bekend.

Andere huizen, contracten en jaren staan in `results.json` onder `huizen`: van € 143 (vast contract) tot € 409 (met een nettarief per uur zoals voorgesteld voor 2029).

## Waar de uitkomst van afhangt

- Prijzen zijn vooraf bekend, zoals in het echt: vandaag, en vanaf 14:00 ook morgen. Op de zonvoorspelling zit een fout. Buitentemperatuur en warmwatergebruik zijn in het model wel precies bekend, dus in een echt huis valt het lager uit.
- De verwarming is vergeleken met een thermostaat die gemiddeld dezelfde temperatuur geeft. Kouder wonen telt dus niet als besparing.
- De boiler is vergeleken met een thermostaat die bijwarmt zodra 30% van het warme water op is. Staat een boiler al op een schema, dan is de winst kleiner.
- Het rendement van de warmtepomp komt uit een gemiddelde curve, niet uit metingen. Het elektrische element is niet meegerekend.
- Teruglevering is met btw gerekend, zoals in `shared/tariff.ts`. Of leveranciers dat vanaf 2027 doen, is niet bevestigd. Zonder btw verandert de totale besparing nauwelijks.
- Nettarief 2029: alleen de duurste en de gratis uren zijn bekend uit het ontwerpbesluit, de rest is op de helft gezet.

## Gegevens en licenties

Prijzen: Energy-Charts, Bundesnetzagentur | SMARD.de, CC BY 4.0. Weer: ERA5 van Copernicus via Open-Meteo, CC BY 4.0. De rendementscurve komt uit de documentatie van ZenMaster (GPL-3.0); er is geen code overgenomen.
