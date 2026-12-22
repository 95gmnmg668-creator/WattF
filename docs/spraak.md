# Spraak voor WattF

Stand van 22 december 2026. Alles draait op de voorbeeldwoning. Er is niets met echt geluid getest, geen taalmodel gemeten en geen echt apparaat benaderd.

## Wat er is

- `shared/voice/`: zinnen begrijpen met vaste regels, vooruitzicht, programma's en gesproken antwoorden.
- `POST /api/ask` met `{"text": "kan de was nu aan?"}` geeft `say`, `why`, `intent` en `steps`. Voor een Siri-opdracht of Home Assistant. Alleen vanaf het thuisnetwerk, en het bedient niets.
- Proefpagina: `npm run preview:voice` bouwt `dist-voice/`. Op claude.ai kan die pagina ook luisteren, voorlezen en Claude vragen wat een onbekende zin betekent. Daar praat WattF alsof hij al kan bedienen. In de app zelf zegt hij dat hij dat nog niet kan.

## Hoe het werkt

1. Vaste regels zoeken de betekenis: schakelen, zuinigheid, tijdstip, kosten, voorspelling, vandaag, instellen of stand.
2. Kennen de regels de zin niet, dan mag een taalmodel een van diezelfde betekenissen kiezen (`shared/voice/meaning.ts`). Alles daarbuiten telt als niet begrepen.
3. WattF rekent zelf bedragen en tijden uit. Een taalmodel verzint dus geen cijfers.
4. Een opdracht die het taalmodel heeft geraden, vraagt WattF eerst terug.

Besloten op 22 december 2026: "zorg voor balans in huis" doet WattF niet. Hij zegt eerlijk dat hij die zin niet kent en stuurt hem ook niet naar een taalmodel. En de verwarming verschuift alleen na een ja, elke keer opnieuw. Ook een voorkeur zoals "op dure dagen altijd zuinig" is geen blijvende toestemming.

Vaste grenzen, hoe iemand het ook vraagt: airfryer nooit op afstand aan, boiler nooit uit, computer nooit uit, zonnepanelen met rust. "Niet uit" wordt nooit "uit". De droger krijgt geen advies voor de nacht (`Load.awake`).

Wat zinnen nu doen, als voorstel:

| Zin | Antwoord |
|---|---|
| Alle lichten uit | Doet het meteen |
| Een beetje zuinig | Noemt de grootste besparing en of het koeler wordt, en vraagt of het mag |
| Zet de vaatwasser aan | Doet het meteen, en noemt een goedkoper moment als dat minstens 10 cent scheelt |
| Wat moet ik doen vandaag? | Alleen wat je zelf moet doen, met één moment en één bedrag |
| Hoe zien de voorspellingen eruit? | Weer, duurste en goedkoopste moment |
| Wat is handig om in te stellen? | Eén programma dat bij de dag past |

De programma's zijn: piek ontwijken, zon benutten, nacht benutten, vooruit warmen en niets doen. Bedragen voor apparaten komen uit de planner van de app, die voor warmte in de voorbeeldwoning uit `shared/dayplan.ts`.

## Voorkeur per soort dag

"Op dure dagen altijd zo zuinig mogelijk" onthoudt een stand voor dure, zonnige of gewone dagen. Bij "wat is handig om in te stellen?" stelt WattF die stand dan voor. De proefpagina onthoudt dat tot je hem sluit. De app onthoudt nog niets en zegt dat ook.

Berekend met `node research/levels.ts` (ruim een minuut): echte uurprijzen en echt weer, regels van 2027, het verzonnen huis uit [research/README.md](../research/README.md). Geschatte besparing per jaar ten opzichte van niets doen, bij een huis dat gemiddeld even warm is:

| Stand | Wat verandert | 17 dec 2025 t/m 16 dec 2026 | 2025 | 2024 | Zonder panelen, laatste jaar |
|---|---|---|---|---|---|
| Comfort | Alleen de boiler schuift | € 137 | € 118 | € 108 | € 97 |
| Zonder gekozen stand | Ook vaatwasser, was en droger wachten | € 165 | € 140 | € 130 | € 127 |
| Zuinig | Ook een halve graad speling in huis | € 220 | € 189 | € 178 | € 172 |
| Zo zuinig mogelijk | Een graad speling, apparaten wachten langer | € 313 | € 266 | € 242 | € 225 |

- De boiler levert zonder dat iemand het merkt al veel op. Hij schuift daarom in elke stand, en wordt nooit minder heet.
- Wachten met apparaten voegt € 22 tot € 30 per jaar toe. Warmte weegt zwaarder: "zuinig" is gemiddeld 0,2 graad koeler, met 19 graden als laagste uur. "Zo zuinig mogelijk" is gemiddeld bijna een halve graad koeler, met 18,5 als laagste. Het minder stoken zelf telt niet mee in de tabel. Dat scheelt in het laatste jaar nog eens € 16 bij "zuinig" en € 34 bij "zo zuinig mogelijk".
- Een echt huis valt waarschijnlijk lager uit. Alle automatismes samen, ook die buiten deze standen, leveren met voorzichtige aannames € 166 tot € 207 op in plaats van € 295. Dat is berekend in het onderzoek naar automatismes.
- In het laatste jaar waren er 107 dagen met een piek vanaf € 0,40, in 2025 waren het er 33 en in 2024 19. Een voorkeur voor dure dagen wordt dus het ene jaar veel vaker gebruikt dan het andere.
- In de voorbeeldwoning rekent WattF boiler en verwarming nu door met `shared/dayplan.ts`. Die weet hoeveel warm water er nog is. Op de koude dag om 17:30 scheelt de boiler daardoor 56 cent, waar de proef eerst € 3 noemde. Voor een echt huis moet eerst gemeten worden hoe goed huis en boiler warmte vasthouden. Tot dan geeft WattF daar de eenvoudige schatting.

## Gemeten

### Zinnen van anderen

[MASSIVE 1.1](https://github.com/alexa/massive) van Amazon (CC BY 4.0) heeft 16.521 Nederlandse zinnen voor spraakhulpen, door mensen vertaald. Met 13.547 zinnen zijn de regels verbeterd, de 2.974 andere zijn alleen gebruikt om te meten:

| | Voor | Na |
|---|---|---|
| "Licht uit" herkend | 35 van 43 | 35 van 43 |
| Waarvan WattF eerst vraagt welke kamer | 0 | 7 |
| Opdracht gehoord in een zin die niet over het huis ging | 5 van 2.598 | 1 van 2.598 |

De belangrijkste vondst: "zet het licht in de garage uit" zette het hele huis donker als WattF geen garage kende, en "het is hier donker" zette het licht juist uit. Beide zijn verholpen. Ook een tijdstip dat WattF niet kent, zoals "om half tien", betekent niet meer "nu". Zinnen over agenda, muziek of mail gaan nooit naar een taalmodel.

### Eigen zinnen

Zinnen die de regels nog niet kenden, in één keer goed: 61 van 92, 44 van 73 en 28 van 46. Ongeveer 6 op de 10, en bijschaven hielp niet bij nieuwe zinnen. Van de 18 fouten in de laatste groep begreep WattF er 14 niet. Daar kan een taalmodel helpen. De 4 andere begreep hij verkeerd, en die komen nooit bij het taalmodel. De zinnen zijn door Claude bedacht, niet door bewoners uitgesproken. De Nederlandse zinnen van Home Assistant (home-assistant-intents 2026.12.1) kennen "alle lichten uit", maar geen van de vage wensen of kostenvragen uit de eerste 92.

### Hulp van Claude

Nog niet gemeten: hier is geen eigen toegang tot een taalmodel voor een test. Op de proefpagina staat een knop die 40 zinnen langs Claude stuurt en de score toont. Ongeveer de helft daarvan hoort niet begrepen te worden.

## Via welk apparaat

| | HomePod mini met Siri | Microfoon op de wandtablet | Home Assistant Voice |
|---|---|---|---|
| Extra kosten | Geen, als je ze al hebt | Geen, als de tablet er al hangt | € 58,95 per stuk, levering pas in 2027 (robbshop.nl) |
| Vaste zinnen | Ja, per zin een opdracht of schakelaar | Ja | Ja |
| Vrije vragen | Omslachtig: eerst een opdracht noemen. Of doorvragen op een HomePod werkt, is niet nagegaan | Ja | Ja |
| WattF praat terug | Ja, via Opdrachten. Vraagt een iPhone op hetzelfde wifi | Ja | Ja |
| Audio blijft thuis | Nee, niet gegarandeerd | Ja, met een lokaal model | Ja, met een lokaal model |
| Wekwoord | Hé Siri | Bestaand Engels wekwoord, of een knop | Bestaand Engels wekwoord |
| Extra nodig | HomeKit-koppeling voor schakelaars | HTTPS of een Android-app voor de microfoon | Home Assistant |

Aanbeveling: de tablet voor vragen, Siri voor vaste opdrachten zoals "alle lichten uit" en "zet Zuinig aan".

- Siri: Hue-lampen luisteren al in het Nederlands ([Hue](https://www.philips-hue.com/nl-nl/explore-hue/works-with/apple-homekit/siri-commands-for-hue-lights)). Een HomePod kan een opdracht uitvoeren en het resultaat voorlezen ([Apple](https://support.apple.com/nl-nl/guide/shortcuts-mac/apd07c25bb38/mac), [iCulture](https://www.iculture.nl/tips/homepod-persoonlijke-verzoeken/)). De nieuwe Siri AI werkt niet in de EU en niet in het Nederlands ([tink](https://www.tink.nl/blog/ios-27-3-is-uit-alles-wat-nieuw-is/)).
- WattF kan zich als HomeKit-apparaat voordoen met [hap-nodejs](https://github.com/homebridge/HAP-NodeJS) (Apache-2.0). Een programma wordt dan een schakelaar. Siri zegt daarbij niet het antwoord van WattF.
- Zelf op een HomePod praten via AirPlay ging na OS 27 bij een deel stuk ([melding](https://github.com/music-assistant/support/issues/6469)). Voor OS 27.2 is een reparatie gemeld.
- Tablet: [Voice Satellite](https://github.com/jxlarrea/voice-satellite-card-integration) (AGPL-3.0) laat zien dat een browser met wekwoord werkt, maar vraagt Home Assistant. Spraakherkenning van de browser zelf stuurt audio standaard naar Google of Apple ([uitleg](https://micdrop.dev/blog/web-speech-api)).
- Een eigen wekwoord trainen ondersteunt Home Assistant alleen in het Engels ([uitleg](https://www.home-assistant.io/voice_control/create_wake_word/)). "WattF" werd in een echt gedicteerde zin "wat F". De naam is dus lastig als wekwoord.

## Verstaan en praten zonder cloud

- [Fluid Speech Pro](https://huggingface.co/rhasspy/fluid-speech-pro-onnx-int8) (CC BY 4.0) is sinds december 2026 de standaard in Home Assistant ([tink](https://www.tink.nl/blog/home-assistant-whisper-fluid-speech-pro)). De makers noemen 5,5 tot 6,8% foute woorden in het Nederlands, en 0,4 seconde voor een opdracht van 3 seconden op een Raspberry Pi 5. Met veel lawaai gaat het fout bij ongeveer 12%.
- Voorlezen kan met Piper (GPL-3.0). Gebruikers noemen de stem Pim het bruikbaarst, maar robotachtig ([forum](https://community.home-assistant.io/t/piper-dutch-language-whats-the-most-normal-one/630924)).

## Taalmodel voor vrije vragen

| | Lokaal | Cloud |
|---|---|---|
| Nodig | Videokaart met minstens 8 GB, gebruikers melden 3 tot 4 seconden. Voor een zuinige kleine pc vond ik geen cijfers | Internet en een sleutel op de server |
| Kosten | Stroom en de kaart, die dag en nacht aan moet | Schatting: € 0,001 tot € 0,02 per vraag, afhankelijk van het model |
| Privacy | Alles blijft thuis | Alleen de tekst van een onbekende zin en de kamernamen gaan weg, geen audio en geen verbruik |

Aanbeveling: beginnen met alleen de regels. Daarna een klein cloudmodel als keuze die standaard uit staat. Een videokaart die altijd aan staat past niet bij besparen.

Een proef met vage wensen zoals "help mijn stroomrekening omlaag" liet zien dat mensen ze waarderen, maar het hard afkeuren als het verkeerde apparaat reageert ([Sasha](https://arxiv.org/abs/2305.09802)). Vandaar het terugvragen.

## Nog te doen

1. Beslissen via welk apparaat je praat.
2. Meten met echte stemmen, en met een taalmodel.
3. Meten hoe goed huis en boiler warmte vasthouden, zodat `shared/dayplan.ts` ook voor een echt huis klopt.
4. Bedienen pas na ADR 0005: "alle lichten uit" is pas gelukt als de lampen dat zelf melden.
