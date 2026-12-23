# Apparaten herkennen aan hun verbruik

De P1-meter ziet het totaal en niet welk apparaat het is. Een wasmachine, droger of vaatwasser verwarmt met een vast vermogen. Dat geeft duidelijke stappen op de meter. WattF neemt één beurt op en zoekt dat patroon daarna terug. De uitkomst is altijd een schatting en staat er ook zo.

## Een beurt opnemen

1. Kies een moment waarop verder weinig groots aangaat. In het donker is het beste, want dan verandert er niets door de zon.
2. Open bij *Apparaten* de droger, wasmachine of vaatwasser en tik op **Neem een beurt op**.
3. Zet het apparaat aan zoals je altijd doet, en blijf in de buurt zoals bij elke beurt.

WattF ziet zelf wanneer het begint. Tik op **Hij is klaar**, of laat het zo: 1,5 uur na het laatste verwarmen stopt de opname vanzelf. Je telefoon mag intussen op slot, want een opname loopt door zolang WattF op de Mac draait. De Mac mag niet in slaap vallen.

Ging er tegelijk iets anders groots aan, dan zegt WattF dat. Een nieuwe, schone opname vervangt dan de oude.

Opnames staan in `data/meter/recognise` op je Mac. **Vergeet de opnames** wist ze.

## Hoe goed werkt het

Getest op openbare metingen van echte apparaten uit [tracebase](https://github.com/areinhardt/tracebase) (Reinhardt e.a., 2012, Open Database License): 9 wasmachines, 2 drogers en 5 vaatwassers. Die zijn opgeteld in 200 nagebootste dagen, samen met een koelkast, waterkoker, kookplaat, strijkijzer en een verzonnen warmtepomp. WattF kreeg één opname per apparaat en een meting per 5 seconden.

| | Dagen herkend | "Waarschijnlijk" klopte |
|---|---:|---:|
| Droger, meter per fase | 98% | 98% |
| Vaatwasser, meter per fase | 98% | 96% |
| Wasmachine, meter per fase | 71% | 93% |
| Droger, alleen totaal | 94% | 98% |
| Vaatwasser, alleen totaal | 90% | 85% |
| Wasmachine, alleen totaal | 59% | 70% |

Zelf narekenen: `node research/recognise.ts <map van tracebase>`.

Wat deze cijfers niet zeggen:

- De methode is bijgesteld op dezelfde metingen. In een echt huis kan het slechter uitpakken.
- De metingen zijn van rond 2011 en beide drogers verwarmen met een element. Een droger met warmtepomp gebruikt veel minder en is lastiger te herkennen. Of WattF genoeg ziet, blijkt uit de eerste opname.
- Zonnepanelen zaten niet in deze test.
- Een ander programma verwarmt korter of langer. Neem dat programma ook een keer op.

Een oordeel komt pas na een minuut of zes verwarmen, zodat een waterkoker niet meetelt. Kleine sprongen, zoals van een lamp, zijn op de meter vaak wel te zien. WattF gebruikt ze niet: onder 300 watt lijken te veel apparaten op elkaar.

## De warmtepomp die altijd loopt

Een warmtepomp gaat geleidelijk meer of minder gebruiken. WattF volgt dat als ondergrond en kijkt alleen naar plotselinge sprongen daarbovenop, en alleen op de fase van het apparaat zelf. Start de warmtepomp zelf met een sprong, dan past die meestal niet bij het vermogen en de duur van de opname. Dit is getest met een verzonnen warmtepomp, niet met een echte.

## Leessnelheid

[Volgens HomeWizard](https://api-documentation.homewizard.com/docs/getting-started) heeft een meter van versie 5.0 elke seconde een nieuwe waarde en een oudere elke 10 seconden. WattF leest elke 5 seconden. Met een meting per 10 seconden bleven de uitkomsten per fase ongeveer gelijk.

## Bestaande open source

Er zijn projecten die dit voor Home Assistant doen, zoals [ha-nilm](https://github.com/lgarciamarrero92/ha-nilm) (Apache-2.0), [WattSplit](https://github.com/fdaneluzzi/wattsplit) (MIT), [PowerGuesser](https://github.com/hrabbach/ha-powerguesser) (Apache-2.0) en [homewizard_nilm](https://github.com/castmo/homewizard_nilm). Ze hebben Home Assistant nodig, en de pagina's van de eerste drie geven geen gemeten nauwkeurigheid. WattF gebruikt er geen code van.

## Nog niet gebouwd: het normale patroon van je huis

Daarmee zou WattF laten zien dat er iets afwijkt, zoals een apparaat dat aan bleef staan of een droger die per beurt meer gaat gebruiken. Dat vraagt metingen van hele dagen en nachten. Die [bewaart WattF nu](meter.md#wat-wattf-bewaart), als *Blijven lezen* aanstaat. Er iets mee doen is de volgende stap.
