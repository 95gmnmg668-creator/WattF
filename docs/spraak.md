# Vragen stellen aan WattF

Rechtsboven op het scherm Nu zit een knop om iets te vragen. Typ je vraag, of dicteer hem met de microfoon van het toetsenbord. Na een minuut zonder nieuwe vraag gaat het scherm terug.

## Hoe het werkt

1. `shared/voice/understand.ts` zoekt met vaste regels de betekenis van een zin. Er is geen taalmodel. Kent WattF een zin niet, dan zegt hij dat.
2. `shared/voice/answer.ts` antwoordt met de prijzen, het weer en de tips die ook op het scherm staan. Tips tellen vanaf 10 cent, net als daar.
3. `POST /api/ask` met `{"text": "kan de was nu aan?"}` geeft onder meer `say` en `why`. Later bruikbaar voor een Siri-opdracht.

## Grenzen

- Echte apparaten bedient WattF niet, en dat zegt hij ook. Alleen in de voorbeeldwoning schakelen nagebootste lampen, tv en vaatwasser.
- De verwarming verschuift hoogstens een halve graad, en alleen na een ja op die ene vraag. Elke keer opnieuw.
- De vaatwasser kan altijd aan. Een goedkoper moment noemt WattF alleen.
- De droger krijgt geen advies voor een beurt tussen 23:00 en 07:00 (`Load.awake`), ook niet op het scherm.
- Airfryer nooit op afstand aan, boiler en computer nooit uit, zonnepanelen met rust. "Niet uit" wordt nooit "uit".
- Noemt iemand een kamer die WattF niet kent, dan vraagt hij welke kamer. Een tijdstip dat hij niet kan onthouden wordt nooit "nu".

## Microfoon

Een eigen microfoonknop is er niet. Spraakherkenning van de browser stuurt audio standaard naar Google of Apple en vraagt HTTPS. De dicteerknop van het toetsenbord vult gewoon het tekstveld. Dat is nog niet op een echte iPhone of tablet getest.

## Gemeten

De regels zijn in de spraakproef (branch `claude/project-thread-gk8gsg`) gemeten: ongeveer 6 op de 10 nieuwe zinnen in één keer goed. Die zinnen zijn door Claude bedacht. De regels zijn daarna op een paar punten aangevuld en niet opnieuw gemeten.
