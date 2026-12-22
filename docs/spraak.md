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

De regels komen uit een spraakproef van 22 december 2026. Daarna zijn ze op een paar punten aangevuld en niet opnieuw gemeten. Er is niets met echte stemmen getest.

Zinnen die de regels nog niet kenden, gingen in ongeveer 6 van de 10 gevallen in één keer goed. Die zinnen zijn door Claude bedacht.

### Zinnen van anderen

[MASSIVE 1.1](https://github.com/alexa/massive) van Amazon (CC BY 4.0) heeft 16.521 Nederlandse zinnen voor spraakhulpen, door mensen vertaald. Met 13.547 zinnen zijn de regels verbeterd, de 2.974 andere zijn alleen gebruikt om te meten:

| | Voor | Na |
|---|---|---|
| "Licht uit" herkend | 35 van 43 | 35 van 43 |
| Waarvan WattF eerst vraagt welke kamer | 0 | 7 |
| Opdracht gehoord in een zin die niet over het huis ging | 5 van 2.598 | 1 van 2.598 |

De belangrijkste vondst: "zet het licht in de garage uit" zette het hele huis donker als WattF geen garage kende, en "het is hier donker" zette het licht juist uit. Beide zijn verholpen. Ook een tijdstip dat WattF niet kent, zoals "om half tien", betekent niet meer "nu".

## Later: praten in plaats van typen

Uitgezocht in dezelfde proef, nog niet gebouwd. Gekozen is de tablet voor vragen. Siri is een latere proef.

### Via welk apparaat

| | HomePod mini met Siri | Microfoon op de wandtablet | Home Assistant Voice |
|---|---|---|---|
| Extra kosten | Geen, als je ze al hebt | Geen, als de tablet er al hangt | € 58,95 per stuk, levering pas in 2027 (robbshop.nl) |
| Vaste zinnen | Ja, per zin een opdracht of schakelaar | Ja | Ja |
| Vrije vragen | Omslachtig: eerst een opdracht noemen. Of doorvragen op een HomePod werkt, is niet nagegaan | Ja | Ja |
| WattF praat terug | Ja, via Opdrachten. Vraagt een iPhone op hetzelfde wifi | Ja | Ja |
| Audio blijft thuis | Nee, niet gegarandeerd | Ja, met een lokaal model | Ja, met een lokaal model |
| Wekwoord | Hé Siri | Bestaand Engels wekwoord, of een knop | Bestaand Engels wekwoord |
| Extra nodig | HomeKit-koppeling voor schakelaars | HTTPS of een Android-app voor de microfoon | Home Assistant |

Aanbeveling: de tablet voor vragen, Siri voor vaste opdrachten zoals "alle lichten uit".

- Siri: Hue-lampen luisteren al in het Nederlands ([Hue](https://www.philips-hue.com/nl-nl/explore-hue/works-with/apple-homekit/siri-commands-for-hue-lights)). Een HomePod kan een opdracht uitvoeren en het resultaat voorlezen ([Apple](https://support.apple.com/nl-nl/guide/shortcuts-mac/apd07c25bb38/mac), [iCulture](https://www.iculture.nl/tips/homepod-persoonlijke-verzoeken/)). De nieuwe Siri AI werkt niet in de EU en niet in het Nederlands ([tink](https://www.tink.nl/blog/ios-27-3-is-uit-alles-wat-nieuw-is/)).
- WattF kan zich als HomeKit-apparaat voordoen met [hap-nodejs](https://github.com/homebridge/HAP-NodeJS) (Apache-2.0). Een programma wordt dan een schakelaar. Siri zegt daarbij niet het antwoord van WattF.
- Zelf op een HomePod praten via AirPlay ging na OS 27 bij een deel stuk ([melding](https://github.com/music-assistant/support/issues/6469)). Voor OS 27.2 is een reparatie gemeld.
- Tablet: [Voice Satellite](https://github.com/jxlarrea/voice-satellite-card-integration) (AGPL-3.0) laat zien dat een browser met wekwoord werkt, maar vraagt Home Assistant. Spraakherkenning van de browser zelf stuurt audio standaard naar Google of Apple ([uitleg](https://micdrop.dev/blog/web-speech-api)).
- Een eigen wekwoord trainen ondersteunt Home Assistant alleen in het Engels ([uitleg](https://www.home-assistant.io/voice_control/create_wake_word/)). "WattF" werd in een echt gedicteerde zin "wat F". De naam is dus lastig als wekwoord.

### Verstaan en praten zonder cloud

- [Fluid Speech Pro](https://huggingface.co/rhasspy/fluid-speech-pro-onnx-int8) (CC BY 4.0) is sinds december 2026 de standaard in Home Assistant ([tink](https://www.tink.nl/blog/home-assistant-whisper-fluid-speech-pro)). De makers noemen 5,5 tot 6,8% foute woorden in het Nederlands, en 0,4 seconde voor een opdracht van 3 seconden op een Raspberry Pi 5. Met veel lawaai gaat het fout bij ongeveer 12%.
- Voorlezen kan met Piper (GPL-3.0). Gebruikers noemen de stem Pim het bruikbaarst, maar robotachtig ([forum](https://community.home-assistant.io/t/piper-dutch-language-whats-the-most-normal-one/630924)).

### Taalmodel voor vrije vragen

| | Lokaal | Cloud |
|---|---|---|
| Nodig | Videokaart met minstens 8 GB, gebruikers melden 3 tot 4 seconden. Voor een zuinige kleine pc vond ik geen cijfers | Internet en een sleutel op de server |
| Kosten | Stroom en de kaart, die dag en nacht aan moet | Schatting: € 0,001 tot € 0,02 per vraag, afhankelijk van het model |
| Privacy | Alles blijft thuis | Alleen de tekst van een onbekende zin en de kamernamen gaan weg, geen audio en geen verbruik |

Aanbeveling: beginnen met alleen de regels. Daarna een klein cloudmodel als keuze die standaard uit staat. Een videokaart die altijd aan staat past niet bij besparen.

Een proef met vage wensen zoals "help mijn stroomrekening omlaag" liet zien dat mensen ze waarderen, maar het hard afkeuren als het verkeerde apparaat reageert ([Sasha](https://arxiv.org/abs/2305.09802)). Vandaar het terugvragen.
