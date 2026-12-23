# Apparaten: uitlezen en later bedienen

Hoe bedienen per apparaat werkt, met wegen, grenzen en bronnen, staat in [bedienen.md](bedienen.md).

Onderzocht op 22 december 2026 in documentatie van fabrikanten, Home Assistant en open-sourceprojecten. Met echte apparaten geprobeerd zijn de P1-meter, de vaatwasser, de lampen en de boiler. "Bedienen" beschrijft wat technisch kan. WattF bevat alleen code om de vaatwasser te starten, die standaard uit staat, om [lampen te schakelen](lampen.md) als iemand erop tikt, en om een [LG-tv uit te zetten](meter.md#je-lg-tvs-erbij) na een tik. Dat laatste is nog niet op een echte tv getest.

| Apparaat | Uitlezen | Weg | Later bedienen |
|---|---|---|---|
| HomeWizard P1 | Vermogen en meterstanden, gemeten. Het totale verbruik in huis is alleen bekend als ook de zonneproductie bekend is | Lokaal, API v1 of v2 | Niet van toepassing |
| SolarEdge-omvormer | Productie en totaal, gemeten | Lokaal, Modbus TCP. De omvormer accepteert één verbinding en kan een tweede meteen verbreken | Vermogen begrenzen bestaat. Instellingen staan in flashgeheugen dat slijt bij vaak schrijven, en begrenzen kan raken aan afspraken met de netbeheerder. Eerst uitzoeken |
| Daikin-warmtepomp en boiler | Temperatuur, stand | Nu via Home Assistant, dat de Daikin-cloud (Onecta) gebruikt. De boiler en de kamertemperatuur ook rechtstreeks via Onecta, met echte apparaten geprobeerd | Temperatuur instellen via Onecta: gebouwd, staat standaard uit, getest met een nagebootste Daikin. Legionellacyclus en minimumtemperatuur blijven altijd bij de warmtepomp |
| Daikin-airco | Aan of uit, temperaturen, bij nieuwere firmware ook vermogen | Lokaal, twee varianten. Veel nieuwere wifi-delen bieden geen van beide. Met `npm run meter` via Onecta, met echte airco's geprobeerd | Aan, uit en temperatuur via Onecta: gebouwd, staat standaard uit, getest met een nagebootste Daikin |
| Bosch-vaatwasser | Stand, programma, resterende tijd, deur | Cloud, Home Connect. Bosch biedt geen officiële lokale weg | Starten en uitgesteld starten. Vraagt een extra recht, en starten op afstand moet op de machine aanstaan |
| Miele-wasmachine en -droger, niet slim | Alleen vermogen | Liefst een vaste meter. Miele verbiedt bij drogers een schakelbaar stopcontact, kijk in de handleiding of een meetstekker mag | Niet mogelijk. WattF adviseert een moment |
| Philips Hue | Lampen en helderheid per kamer. Verbruik is een schatting | Lokaal, API v2 | Aan, uit en dimmen met dezelfde sleutel |
| Hue Sync Box | Aan of stand-by, verbruik geschat | Lokaal | Aan en uit |
| LG-tv | Aan of stand-by, verbruik geschat | Lokaal, na toestemming op de tv | Uitzetten zit erin, over dezelfde verbinding en standaard uit. Nog niet op een echte tv getest. Aanzetten zit er niet in |
| Oude tv zonder updates | Alleen vermogen | Meetstekker. De tv zelf blijft van het netwerk | Niet via het netwerk |
| Apple TV | Afspelen of stand-by. Betrouwbaar weten of hij aanstaat kan volgens Home Assistant niet altijd | Home Assistant, lokaal | Slaapstand via Home Assistant |
| PlayStation 5 | Aan of stand-by, verbruik geschat | Lokaal zoekbericht | Wekken en slaapstand kan met een PlayStation-aanmelding, via projecten zoals playactor |
| Gamingcomputer | Vermogen | Meetstekker | Niet met een stekker uitschakelen, dat kan bestanden beschadigen |
| Laptops | Niet, klein verbruik | Valt onder Overig | Niet nodig |
| Airfryer | Vermogen | Meetstekker die 16 A aankan | Niet op afstand inschakelen, brandgevaar |

Airfryer, PlayStation, computer, tv en vergelijkbare apparaten staan maar af en toe aan. Geen antwoord betekent daar "waarschijnlijk uit" en geen storing.

## Bekeken open-sourceprojecten

Gebruikt als onderdeel: React, Vite, Vitest, Zod, lgtv2 en ws (alle MIT).

Gebruikt om protocollen te controleren, zonder code over te nemen: homewizard-energy-api, homebridge-daikin-local en homebridge-philips-hue-sync-box (MIT), homebridge-daikin-local-platform (Apache-2.0), playactor (ISC), ioBroker.homeconnect (MIT).

Bekeken en niet gebruikt: EMHASS (MIT), Akkudoktor-EOS (Apache-2.0) en evcc (MIT, deels alleen voor sponsors). Ze maken plannen voor batterijen en laadpalen en zijn te zwaar voor de vraag "nu of later".
