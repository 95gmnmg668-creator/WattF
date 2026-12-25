# Weer op het scherm

Op het Nu-scherm staat een regel over het weer als er iets te melden is: motregen, regen of mist in de komende 12 uur, en slecht weer in de komende 24 uur. Is er niets, dan staat er niets. Er staan er hooguit twee, de belangrijkste eerst. De regel staat boven de tip en verandert niets aan de tip, de agenda of de melding van de vaatwasser. Alleen het grapje over de lampen wijkt.

Het blijft een verwachting per uur van [Open-Meteo](https://open-meteo.com/en/docs), voor de plaats die bij Instellingen is gekozen. **Het is geen officiële waarschuwing.** Open-Meteo geeft die niet. De codes geel, oranje en rood komen van het [KNMI](https://www.knmi.nl/kennis-en-datacentrum/uitleg/kleurcodes-waarschuwingen), en WattF haalt ze niet op.

| Op het scherm | Vanaf | Bron van de grens |
|---|---|---|
| Harde wind | gemiddeld 50 km/u, windkracht 7 | [KNMI, windschaal](https://www.knmi.nl/kennis-en-datacentrum/uitleg/windschaal-van-beaufort) |
| Stormachtige wind | gemiddeld 62 km/u, windkracht 8 | idem |
| Storm | gemiddeld 75 km/u, windkracht 9 | idem |
| Zware windstoten | stoten van 75 km/u | [KNMI, windstoten](https://www.knmi.nl/kennis-en-datacentrum/uitleg/windstoten) |
| Mist | weercode voor mist | Open-Meteo |
| Dichte mist | zicht onder 200 meter | [KNMI, kleurcodes](https://www.knmi.nl/kennis-en-datacentrum/uitleg/kleurcodes-waarschuwingen) |
| Motregen | weercode voor motregen, minstens 0,1 mm in een uur | Open-Meteo |
| Regen | minstens 0,2 mm in een uur | eigen keuze |
| Harde regen | weercode voor zware regen, of 5 mm in een uur | Open-Meteo, en de 5 mm is een eigen keuze. Het KNMI noemt geen grens per uur voor harde regen, wel meer dan 25 mm voor een [hoosbui](https://www.knmi.nl/kennis-en-datacentrum/uitleg/regenintensiteit) |
| Sneeuw, ijzel, onweer | weercode | Open-Meteo |

Gladheid door bevriezing van een natte weg staat er niet bij. Daarvoor is de temperatuur van de weg nodig, en die geeft de bron niet.

In de tekening zie je motregen, regen en harde regen aan de druppels, en harde wind en storm aan de windvlagen en de bomen.

## Het weer van nu

Rechtsboven op Nu staat altijd een klein rond knopje met een icoon en de temperatuur, ook als er niets te melden is. Een tik laat op de plek van de tip zien hoe het buiten is, met de komende uren. Vanaf daar ga je met "Bekijk de hemel" naar de [sterrenhemel](sterrenhemel.md), ook overdag en bij bewolking. Het huis en de kosten blijven in beeld, en na een minuut gaat het paneel vanzelf dicht. Zonder weergegevens blijft het knopje staan, zodat je altijd bij de hemel kunt. Het staat in `web/src/Weather.tsx`, de iconen en woorden in `web/src/hour.ts`.

## Je eigen plaats

Bij Instellingen zoek je je plaats op in een lijst van alle woonplaatsen van Nederland. Die lijst zit in WattF zelf (`shared/towns.json`), dus wat je typt gaat nergens heen. Naar Open-Meteo gaat alleen het midden van de plaats, afgerond op ongeveer een kilometer. Je keuze staat in `data` op je eigen computer. Hebben plaatsen dezelfde naam, dan staat de provincie of de gemeente erachter.

De lijst komt uit de Basisregistratie Adressen en Gebouwen (BAG), via [PDOK](https://www.pdok.nl). Bijwerken gaat met `node research/places.ts`.

Voor Nederland geeft Open-Meteo het [KNMI-model HARMONIE](https://open-meteo.com/en/docs/knmi-api) terug, met vakjes van 2 km. Vergeleken op 24 december 2026: zonder keuze van een model kwamen voor een punt midden in het land precies dezelfde getallen terug als met dat model. Verder dan tweeënhalve dag vooruit komt de verwachting uit een grover model.

**Onweer mist.** Volgens Open-Meteo levert dat KNMI-model geen weercode voor onweer. In de 92 dagen tot en met 24 december 2026 gaf de bron op vier punten in Nederland geen enkel uur onweer, terwijl het Duitse model ICON er vijf gaf. De melding en de tip voor onweer verschijnen dus waarschijnlijk niet.

## Tips door het weer

Er staat steeds één tip op het scherm, met de knop ernaast blader je verder. Ramen dicht en eerder vertrekken gaan voor, daarna de was. Elke tip is uit te zetten bij Instellingen, Weertips. Een tip die geld bespaart, verschijnt pas vanaf € 0,10. WattF bedient hier niets voor.

| Tip | Wanneer |
|---|---|
| Was buiten | De wasmachine draait of is hooguit drie uur klaar, en de was droogt voordat het gaat regenen, hard waait of donker wordt |
| Zon op komst | Vanaf 13:00, als de prijzen van morgen bekend zijn, er morgen minstens twee uur veel zon is (350 W/m²) en wassen dan goedkoper is |
| Kou op komst | Vanaf 12:00, als het morgen gemiddeld minstens 3 graden kouder is en hooguit 8 graden, en er een warmtepomp is |
| Ramen dicht | Drie uur voor stormachtige wind, zware windstoten, onweer of harde regen. Van oktober tot en met december ook over blad in de dakgoot |
| Vorst | Vanaf 12:00, als het de komende nacht -3 graden of kouder wordt en de vorige nacht niet |
| Vertrek | Bij een afspraak binnen twee uur, als het onderweg regent of glad of mistig is. De agenda is nog verzonnen |

**Opmerkingen.** Een knipoog zonder bedrag, in één kleine regel onder de bedragen. Hij wijkt voor alles: er staat alleen iets als er geen tip, piek, slecht weer, afspraak, melding van de vaatwasser of opmerking over de lampen is. Sneeuw, gewone regen en mist tellen hier niet als slecht weer. Hooguit één per dag, weg te tikken, en gewone opmerkingen hooguit één dag op drie. Alleen een mooi weekend, sneeuw en de klok komen altijd in aanmerking. Elke keer staat er een andere tekst. De grenzen zijn een eigen keuze, en WattF kent geen vrije dagen of roosters.

| Opmerking | Wanneer |
|---|---|
| Weekendje weg, strand of werken | Van 11 tot 17 uur steeds 23 tot 33 graden, droog, zonnig en minder dan windkracht 5. Donderdag en vrijdag gaat het over het hele weekend |
| Sneeuw | Het sneeuwt nu |
| Schaatsen | Drie dagen steeds onder nul en gemiddeld hooguit -3 graden. Of het ijs veilig is, weet WattF niet |
| Koud en zonnig | De hele middag hooguit 5 graden, droog en zonnig |
| Vliegerweer | September tot en met november, een droge middag met 25 tot 50 km/u wind |
| Mist | Het is nu mistig |
| Grauwe dag | Oktober tot en met maart, een grijze natte middag |
| Klok | De dag voor zomertijd of wintertijd |
| Meer licht | 22 tot en met 27 december |

**De was.** Hoe snel water verdampt, volgt uit temperatuur, luchtvochtigheid, wind en zon, met de formule van Penman zoals Shuttleworth die in 1993 opschreef voor open water. De wind in een tuin telt voor de helft van de verwachting. Dat een volle waslijn droog is na 1 mm verdamping is een eigen schatting, niet gemeten. De besparing is wat de droger op dat moment zou kosten. Met zonnepanelen is dat op een zonnige dag vaak bijna niets, en dan verschijnt de tip niet.

Of de wasmachine klaar is, komt uit het [herkennen](herkennen.md) via de meter, dus alleen als hij is opgenomen en de herkenning zeker genoeg is. Zonder bekende eindtijd rekent WattF met twee uur.

**De kou.** Het bedrag komt uit een gemiddeld huis met een warmtepomp, niet uit je eigen verbruik.
