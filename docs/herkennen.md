# Apparaten herkennen aan hun verbruik

De P1-meter ziet het totaal en niet welk apparaat het is. Een wasmachine, droger, vaatwasser of oven verwarmt met een vast vermogen. Dat geeft duidelijke stappen op de meter. WattF neemt één beurt op en zoekt dat patroon daarna terug. De uitkomst is altijd een schatting en staat er ook zo.

## Een beurt opnemen

1. Open bij *Apparaten* een apparaat zonder koppeling, zoals de droger, wasmachine of oven, en tik op **Neem een beurt op**.
2. Zet het apparaat aan zoals je altijd doet, en blijf in de buurt zoals bij elke beurt.
3. Laat andere grote apparaten uit tot er *Alles mag weer aan* staat. Dat is 7 minuten nadat WattF het apparaat zag beginnen.
4. Staat er *Genoeg gezien*, dan kun je stoppen en bewaren. Dat is na 20 minuten, en bij een wasmachine of vaatwasser na 40 minuten.

Het scherm laat live zien hoeveel watt het hele huis gebruikt, met de piek, en wat daarvan het apparaat is. Op elk scherm staat *Neemt op* zolang het duurt.

Laat je het zo, dan stopt de opname 1,5 uur na het laatste verwarmen vanzelf. Is het apparaat zelf ook klaar als je stopt, dan weet WattF hoe lang een beurt duurt en kan het later schatten wanneer hij klaar is. Je telefoon mag intussen op slot, want een opname loopt door zolang WattF draait. Draait het op een Mac, dan mag die niet in slaap vallen.

Ging er in de eerste minuten nog iets groots aan, dan zegt WattF dat. Een nieuwe, schone opname vervangt dan de oude. In het donker opnemen is het beste, want dan verandert er niets door de zon.

Opnames staan in `data/meter/recognise` op de computer waarop WattF draait. **Vergeet de opnames** wist ze.

Een apparaat dat al gekoppeld is, zoals een vaatwasser via Home Connect, hoef je niet op te nemen. Dat geeft zelf door of het aanstaat. De knop staat er dan niet en een eerdere opname telt niet meer mee.

## De oven

Een oven verwarmt eerst een tijd achter elkaar en schakelt daarna steeds kort aan en uit. WattF onthoudt dat ritme in plaats van het aantal keren, want de ene keer staat hij langer aan dan de andere. Laat hem voor een opname minstens een kwartier na het opwarmen aan, met iets erin en terwijl je erbij bent. Een kookplaat schakelt soms ook zo. Het verschil zit dan in het vermogen en de fase.

## Zelf een apparaat toevoegen

1. Tik bij *Apparaten* onder de lijst op **Voeg een apparaat toe**, geef het een naam en tik op **Voeg toe en meet**.
2. Zet het aan zodra WattF dat vraagt, en zet verder even niets aan of uit.
3. Een klein apparaat zet je daarna weer uit. Pas als er evenveel bij komt als er weer af gaat, weet WattF zeker dat hij het was.
4. Vanaf ongeveer 300 watt is aanzetten genoeg. Laat je hem 20 minuten aan, dan leert WattF hem ook herkennen.

Daarna staat er wat hij gebruikt en wat dat per uur kost met het tarief van nu. Naam wijzigen, opnieuw meten en weghalen kan op dezelfde plek. Weghalen wist ook de metingen. De namen staan in `data/meter/eigen.json` en gaan mee in de reservekopie. Toevoegen kan ook in Terminal, met `npm run meter -- apparaat`.

Een apparaat onder 300 watt herkent WattF later niet. Het bedrag per dag geldt als het altijd aan staat, met het gemiddelde van de tarieven die nu bekend zijn.

**Hoe klein mag het zijn?** Getest met 400 nagebootste metingen per vermogen, met een koelkast en andere apparaten uit tracebase en een verzonnen warmtepomp:

| Vermogen | Goed, per fase | Fout, per fase | Goed, alleen totaal | Fout, alleen totaal |
|---:|---:|---:|---:|---:|
| 10 watt | 0% | 4% | 0% | 7% |
| 20 watt | 73% | 3% | 29% | 6% |
| 50 watt | 76% | 6% | 46% | 12% |
| 90 watt | 85% | 1% | 64% | 4% |
| 150 watt | 94% | 0% | 80% | 2% |
| 250 watt | 96% | 0% | 85% | 2% |
| 1000 watt | 100% | 0% | 97% | 0% |

Goed is binnen 15% of 5 watt. Bij de rest zag WattF binnen tien minuten niets, dan meet je opnieuw. Zonnepanelen zaten niet in deze test. Meet kleine apparaten daarom liever in het donker. Zelf narekenen: `node research/measure.ts <map van tracebase>`.

## Hoe goed werkt het

Getest op openbare metingen van echte apparaten uit [tracebase](https://github.com/areinhardt/tracebase) (Reinhardt e.a., 2012, Open Database License): 9 wasmachines, 2 drogers en 5 vaatwassers. Die zijn opgeteld in 200 nagebootste dagen, samen met een koelkast, waterkoker, kookplaat, strijkijzer en een verzonnen warmtepomp. WattF kreeg één opname per apparaat en een meting per 5 seconden.

| | Dagen herkend | "Waarschijnlijk" klopte |
|---|---:|---:|
| Droger, meter per fase | 97% | 99% |
| Vaatwasser, meter per fase | 97% | 94% |
| Wasmachine, meter per fase | 80% | 84% |
| Oven (verzonnen), meter per fase | 99% | 88% |
| Droger, alleen totaal | 94% | 97% |
| Vaatwasser, alleen totaal | 83% | 83% |
| Wasmachine, alleen totaal | 60% | 68% |
| Oven (verzonnen), alleen totaal | 94% | 80% |

Met twee opnames van de wasmachine, het liefst van twee verschillende programma's, werd die per fase op 88% van de dagen herkend. Dan klopte "waarschijnlijk" in 83% van de gevallen.

Is de vaatwasser gekoppeld en doet die dus niet mee, dan klopte "waarschijnlijk" bij de andere apparaten iets minder vaak: per fase 82% bij de wasmachine, 98% bij de droger en 85% bij de oven. Soms wordt de vaatwasser dan voor een ander apparaat aangezien.

Hoe een opname verloopt maakt zo veel uit, per fase:

| Opname | Droger | Vaatwasser | Wasmachine |
|---|---:|---:|---:|
| De hele beurt, verder niets aan | 97% | 97% | 80% |
| Na 7 minuten gaan er andere apparaten aan | 97% | 94% | 79% |
| Er gaat van alles aan, ook in het begin | 88% | 91% | 74% |
| Gestopt na 20 minuten | 97% | 90% | 75% |
| Gestopt na 40 minuten | 97% | 93% | 79% |

Zelf narekenen: `node research/recognise.ts <map van tracebase>`. Bovenin dat bestand staat hoe je de andere opnames kiest.

Wat deze cijfers niet zeggen:

- De methode is bijgesteld op dezelfde metingen. In een echt huis kan het slechter uitpakken.
- De metingen zijn van rond 2011 en beide drogers verwarmen met een element. Een droger met warmtepomp gebruikt veel minder en is lastiger te herkennen. Of WattF genoeg ziet, blijkt uit de eerste opname.
- In tracebase staat geen oven. De oven in de test is verzonnen, met elke keer een andere duur en een ander ritme.
- Zonnepanelen zaten niet in deze test.
- Een ander programma verwarmt korter of langer. Neem dat programma ook een keer op.

Een oordeel komt pas na een minuut of zes verwarmen, zodat een waterkoker niet meetelt. Kleine sprongen, zoals van een lamp, zijn op de meter vaak wel te zien. WattF gebruikt ze wel om iets eenmalig te meten, maar niet om te herkennen: onder 300 watt lijken te veel apparaten op elkaar.

## De warmtepomp die altijd loopt

Een warmtepomp gaat geleidelijk meer of minder gebruiken. WattF volgt dat als ondergrond en kijkt alleen naar plotselinge sprongen daarbovenop, en alleen op de fase van het apparaat zelf. Start de warmtepomp zelf met een sprong, dan past die meestal niet bij het vermogen en de duur van de opname. Dit is getest met een verzonnen warmtepomp, niet met een echte.

## Leessnelheid

[Volgens HomeWizard](https://api-documentation.homewizard.com/docs/getting-started) heeft een meter van versie 5.0 elke seconde een nieuwe waarde en een oudere elke 10 seconden. WattF leest elke 5 seconden. Met een meting per 10 seconden bleven de uitkomsten per fase ongeveer gelijk.

## Bestaande open source

Er zijn projecten die dit voor Home Assistant doen, zoals [ha-nilm](https://github.com/lgarciamarrero92/ha-nilm) (Apache-2.0), [WattSplit](https://github.com/fdaneluzzi/wattsplit) (MIT), [PowerGuesser](https://github.com/hrabbach/ha-powerguesser) (Apache-2.0) en [homewizard_nilm](https://github.com/castmo/homewizard_nilm). Ze hebben Home Assistant nodig, en de pagina's van de eerste drie geven geen gemeten nauwkeurigheid. WattF gebruikt er geen code van.

## Nog niet gebouwd: het normale patroon van je huis

Daarmee zou WattF laten zien dat er iets afwijkt, zoals een apparaat dat aan bleef staan of een droger die per beurt meer gaat gebruiken. Dat vraagt metingen van hele dagen en nachten. Die [bewaart WattF nu](meter.md#wat-wattf-bewaart), als *Blijven lezen* aanstaat. Er iets mee doen is de volgende stap.
