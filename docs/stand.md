# Wat is echt en wat niet

Per onderdeel: wat gemeten is, wat geschat is en wat alleen met nagebootste apparaten is getest.

| Onderdeel | Stand |
|---|---|
| Stroomprijzen, met ANWB Energie, Zonneplan, Energiedirect, NextEnergy, easyEnergy en Essent | Echt. Voor ANWB vergelijkt WattF de uitkomst met de prijzen van ANWB zelf |
| Weer | Echt |
| Prijzen die nog niet bekend zijn | Geschat uit eerdere dagen met vergelijkbaar weer |
| Koppelingen met apparaten | Gebouwd en getest met nagebootste apparaten. Ook met echte apparaten geprobeerd: de P1-meter, de Bosch-vaatwasser, lampen van Philips Hue en een Daikin-boiler |
| Hoeveel warm water er nog in de boiler zit | Geschat uit de gemeten temperatuur, 200 liter en een gemiddeld gebruik. Zet `litres` bij de boiler in `data/config.json` als die groter of kleiner is |
| Goed moment om te douchen | Schatting voor één gemiddelde douche van 57 liter ([CBS](https://www.cbs.nl/nl-nl/longread/aanvullende-statistische-diensten/2022/watergebruik-thuis--wgt---2021/6-de-douche)). Klopt alleen als de warmtepomp de boiler na het douchen vanzelf bijverwarmt. Staat de boiler op vaste tijden, dan maakt het douchemoment voor de kosten weinig uit |
| Besparing op de verwarming | Geschat voor een gemiddeld, goed geïsoleerd huis. WattF vraagt eerst of het een halve graad warmer of koeler mag. In de voorbeeldwoning doet een ja iets met de nagebootste verwarming, met echte apparaten is het alleen advies |
| Bespaard | Schatting, op het scherm Prijzen. Telt alleen de vaatwasser die rond het aangeraden tijdstip start, en de verwarming na een ja: wat starten kostte toen de tip verscheen, min wat het kostte toen hij echt startte. Boiler, was en droger tellen niet mee, want daar kan WattF niet zien of een tip is gevolgd. In de voorbeeldwoning is het huishouden verzonnen |
| Vandaag en gisteren | Wat vandaag tot nu toe kost, naast gisteren tot dezelfde tijd, op het scherm Nu. Een tik opent de terugblik op de vorige dag. Het totaal komt van de meter. Lampen, tv en vaatwasser zijn geschat, was, droger en oven pas na een opname. Verwarming, boiler en airco volgen wat Daikin meldt, als het apparaat dat doet. De rest heet Overig. Alleen met nagebootste apparaten getest. In de voorbeeldwoning is de dag verzonnen |
| Familieagenda | Alleen in de voorbeeldwoning, met verzonnen mensen en afspraken. Hoe Apple Agenda later kan staat in [docs/agenda.md](agenda.md) |
| Gezinstaken | Onder "Niet vergeten" staan korte taken zoals melk of stofzuigen. Je voegt ze toe via het vraagveld en tikt ze weg. Uitleg in [docs/taken.md](taken.md) |
| Kliko-melding | Zegt vanaf 17:00 de avond ervoor welke kliko buiten moet, uit een lijst die je zelf plakt. In de voorbeeldwoning zijn de dagen verzonnen. Uitleg in [docs/kliko.md](kliko.md) |
| Op tijd vertrekken | Zegt wanneer iemand weg moet, met de drukte op de weg. Nog niet met een echte sleutel van TomTom geprobeerd. In de voorbeeldwoning is de drukte verzonnen. Uitleg in [docs/vertrek.md](vertrek.md) |
| Vragen stellen | Typen of dicteren met het toetsenbord, vaste regels, geen taalmodel. Antwoorden komen uit dezelfde berekening als het scherm. Uitleg in [docs/spraak.md](spraak.md) |
| Apparaten bedienen | De Bosch-vaatwasser, standaard uit. Met een [knop op het scherm](meter.md#je-vaatwasser-erbij) die je zelf bevestigt, of vanzelf. De knop is alleen met een nagebootste machine getest. Een echte machine is één keer met succes gestart, zelf het goedkoopste moment kiezen is alleen met een nagebootste machine getest. [Lampen van Philips Hue](lampen.md) gaan aan en uit met een tik op het scherm, ook standaard uit. Eén lamp schakelen is met een echte bridge gelukt, de knoppen op het scherm zijn met een nagebootste bridge getest. [LG-tv's](meter.md#je-lg-tvs-erbij) gaan uit met een tik op het scherm, ook standaard uit en nog niet op een echte tv getest. Aanzetten kan WattF niet. [Boiler, verwarming en airco's van Daikin](meter.md#daikin-bedienen) zijn te bedienen als je dat bij Instellingen aanzet. Een airco is zo met een echt apparaat bediend, de rest alleen met een nagebootste Daikin. De rest zit er niet in. [docs/bedienen.md](bedienen.md) beschrijft per apparaat hoe het zou kunnen |
| Sterrenhemel | Op een heldere avond staat er een kleine echte afbeelding van de maan of een planeet op Nu. Een tik vliegt het zonnestelsel in. Berekend, geen waarneming. Uitleg in [docs/sterrenhemel.md](sterrenhemel.md) |
| Oud en nieuw | Op 31 december telt het scherm vanaf 23:59 af, op de klok van de computer waar WattF op draait. Een scherm in slaapstand gaat er niet van aan |
| Alle apparaten samen plannen | Rekenwerk in `shared/dayplan.ts`, nog niet aan het scherm gekoppeld. Wat het in een verzonnen huis oplevert staat in [research/README.md](../research/README.md) |
