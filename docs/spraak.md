# Spraak voor WattF

Tussenstand van 22 december 2026, nog niet af. Alles draait op de voorbeeldwoning. Er is niets met echt geluid getest en geen echt apparaat benaderd.

## Wat er is

- `shared/voice/`: zinnen begrijpen met vaste regels, vooruitzicht, programma's en gesproken antwoorden. `Engine.ask()` geeft het antwoord. Er is nog geen scherm en geen microfoon.
- Vage woorden komen op één schaal: comfort, balans, zuinig, zo zuinig mogelijk. Dat is een voorstel, nog niet besproken.
- De droger krijgt nooit een advies voor de nacht (`Load.awake` in `shared/plan.ts`).

## Gemeten: vaste regels zijn niet genoeg

Zinnen die de regels nog niet kenden, in één keer goed: 61 van 92, 44 van 73 en 27 van 46. Ongeveer 6 op de 10 dus, en na bijschaven werd dat bij nieuwe zinnen niet beter. De zinnen zijn door Claude bedacht, niet door bewoners uitgesproken. De Nederlandse zinnen van Home Assistant (home-assistant-intents 2026.12.1) kennen "alle lichten uit", maar geen van de vage wensen of kostenvragen uit de eerste 92.

Voorlopige conclusie: vaste regels voor opdrachten, een taalmodel voor vrije vragen, dat alleen uit dezelfde vaste betekenissen mag kiezen.

## Gevonden

- De nieuwe Siri AI werkt niet in de EU en niet in het Nederlands ([tink](https://www.tink.nl/blog/ios-27-3-is-uit-alles-wat-nieuw-is/)), en op HomePod alleen op de mini 2 ([Appdook](https://appdook.com/news/homepod-software-27-3-siri-ai)).
- Gewone Siri kan op een HomePod wel een opdracht uit de app Opdrachten uitvoeren en het resultaat voorlezen ([Apple](https://support.apple.com/nl-nl/guide/shortcuts-mac/apd07c25bb38/mac)). Hue-lampen bedient Siri al in het Nederlands ([Hue](https://www.philips-hue.com/nl-nl/explore-hue/works-with/apple-homekit/siri-commands-for-hue-lights)).
- Zelf laten praten via AirPlay ging na OS 27 bij een deel van de HomePods stuk ([melding](https://github.com/music-assistant/support/issues/6469)). Voor de mini 2 is er een reparatie gemeld.
- Nederlands verstaan met open modellen: 8 tot 12% foute woorden gemiddeld ([test](https://github.com/The-AI-Factory/murmel-flash-dutch-stt-eval), gemaakt door een partij met een eigen model erin).
- Een eigen wekwoord trainen ondersteunt Home Assistant alleen in het Engels ([uitleg](https://www.home-assistant.io/voice_control/create_wake_word/)).
- Nederlandse Piper-stemmen: gebruikers noemen Pim de bruikbaarste, maar robotachtig ([forum](https://community.home-assistant.io/t/piper-dutch-language-whats-the-most-normal-one/630924)).

## Nog te doen

1. Proefpagina waarop je zinnen kunt proberen, met de voorbeelddagen.
2. `POST /api/ask`, zodat een Siri-opdracht of Home Assistant een vraag kan stellen.
3. Routes vergelijken: HomePod met Opdrachten, microfoon op de tablet, Home Assistant Voice. Met kosten, privacy en wat lokaal blijft.
4. Taalmodel voor vrije vragen uitwerken: lokaal of cloud.
5. Aansluiten op de regels uit het onderzoek naar automatismes, zodra die er staan.
6. Voorleggen: wat "balans" betekent en via welk apparaat je praat.
