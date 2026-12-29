# Je eigen huis aansluiten

WattF leest alleen uit. De enige uitzondering is de vaatwasser, en alleen als je dat bij het koppelen aanzet. Zodra je het eerste apparaat verbindt, stopt de voorbeeldwoning en leest WattF de apparaten die jij daarin zet. Apparaten die je weglaat, benadert WattF niet.

```sh
npm run connect
```

WattF vraagt welk apparaat je wilt verbinden en wat daarvoor nodig is, leest het één keer uit en bewaart het pas als dat lukt. Herhaal dit per apparaat en start WattF daarna opnieuw. Begin met de slimme meter, dan klopt het bedrag op het scherm Nu.

Adressen vind je in de app van je router. Geef elk apparaat daar een vast adres. Sneller kan ook: `npm run connect -- lampen <adres>`.

Namen, je eigen plaats voor het weer (`location`) en het vermogen van je panelen (`solarKwp`) pas je aan in `data/config.json`. Een stad kiezen bij Instellingen gaat voor `location`. Alle mogelijkheden staan in `config.example.json`. Een apparaat zonder `link` staat wel in de lijst, maar als niet gekoppeld.

## Per apparaat

| Apparaat | Wat je eerst doet |
|---|---|
| HomeWizard P1-meter of meetstekker | Zet in de HomeWizard-app bij de meter *Lokale API* aan. Kan dat niet, dan vraagt WattF je om de knop op het apparaat in te drukken |
| SolarEdge | Modbus TCP moet aanstaan in de omvormer. Dat staat standaard uit, soms moet je installateur het doen. De omvormer accepteert maar één verbinding tegelijk, dus niet samen met Home Assistant |
| SolarEdge, zonder kabel | Via internet, met `npm run meter`. Zie [Je zonnepanelen erbij](meter.md#je-zonnepanelen-erbij) |
| Philips Hue | Je drukt op de ronde knop van de bridge |
| Hue Sync Box | Je houdt de knop ongeveer drie seconden ingedrukt |
| Bosch-vaatwasser | Zie [Bosch-vaatwasser koppelen](#bosch-vaatwasser-koppelen) |
| Daikin-airco | Alleen het adres. WattF probeert de oude en de nieuwe lokale verbinding. Werken beide niet, kies dan *Airco via Home Assistant* |
| LG-tv | Zet de tv aan en accepteer het verzoek op het scherm. WattF vraagt daarna of je hem vanaf het scherm mag uitzetten, Enter betekent nee |
| PlayStation 5 | Alleen het adres |
| Boiler aan een Daikin-warmtepomp | Kan rechtstreeks met `npm run meter`, zie [Je boiler erbij](meter.md#je-boiler-erbij). Met `npm run connect` gaat het via Home Assistant |
| Warmtepomp, boiler, Apple TV en al het andere | Via Home Assistant. Maak in je profiel een toegangstoken. Warmtepomp, boiler en Apple TV kies je daarna uit een lijst, andere apparaten zet je zelf in `data/config.json` |
| Wasmachine, droger, computer, airfryer, oude tv (`oldtv`) | Met een meetstekker. Controleer eerst of de stekker het vermogen aankan. Kijk bij een droger ook in de handleiding: Miele verbiedt daar een schakelbaar stopcontact |

Sleutels komen in `data/`. Deel die map met niemand.

## Bosch-vaatwasser koppelen

De vaatwasser moet al in de Home Connect-app staan. Gebruik je alleen `npm run meter`, volg dan vanaf stap 4 [de stappen voor de meter](meter.md#je-vaatwasser-erbij). Stap 1 tot en met 3 en het inloggen met de code zijn gewone webpagina's, dus dat kan waarschijnlijk ook op een iPhone. In een browser op een Mac is het gelukt. WattF zelf draait op een computer die aan blijft. Een telefoon kan dat niet.

1. Maak een gratis account op [developer.home-connect.com](https://developer.home-connect.com/user/register).
2. [Registreer een applicatie](https://developer.home-connect.com/applications/add). Kies bij *OAuth Flow* voor **Device Flow**. Vul bij *Home Connect User Account for Testing* het e-mailadres van je Home Connect-app in, in kleine letters. Laat *Redirect URI* leeg en vink niets extra's aan.
3. Kopieer de *Client ID*, log uit bij de ontwikkelaarspagina en wacht een kwartier. Eerder werkt de koppeling vaak nog niet.
4. Start op de computer `npm run connect`, kies de vaatwasser en vul de Client ID in.
5. WattF vraagt of het de vaatwasser zelf mag starten. Enter betekent alleen meekijken.
6. Open de link die WattF toont, vul de code in en log in met het account van je Home Connect-app. WattF zegt hoe lang de code geldig is.

Meldt Home Connect *Token refers to an unknown account*, log dan in de Home Connect-app opnieuw in met het account waarmee je toestemming gaf, en kijk of de vaatwasser daar staat. Bij de eerste proef werkte het daarna.

**Mag WattF starten?** Zet *Start op afstand* op de machine dan op handmatig, niet op permanent. Je kiest een programma, sluit de deur en drukt op *Start op afstand*. Na enkele minuten plant WattF het goedkoopste moment. Dat geldt voor één beurt. Gekozen extra's, zoals *Extra droog*, stuurt WattF mee. Dat laatste is alleen met een nagebootste machine getest.

Eén start op een echte vaatwasser is gelukt. Het zelf kiezen van het moment is alleen met een nagebootste vaatwasser getest. Blijf er de eerste keer bij. Uitzetten kan door `control` in `data/config.json` op `false` te zetten en WattF opnieuw te starten.

## SolarEdge verbreekt de verbinding

Het adres klopt dan, maar de omvormer weigert het gesprek. Welke oorzaak het is, valt van buiten niet te zien. Loop dit op volgorde na:

1. **Leest iets anders de omvormer al uit?** Denk aan Home Assistant, een laadpaal of een thuisbatterij. [SolarEdge staat maar één verbinding toe](https://knowledge-center.solaredge.com/sites/kc/files/sunspec-implementation-technical-note.pdf). Stop het andere programma en wacht ruim twee minuten.
2. **Zit de omvormer met een netwerkkabel aan je router?** SolarEdge ondersteunt Modbus TCP alleen via de kabel, niet via wifi.
3. **Zet Modbus TCP uit en weer aan.** Dat hielp [een andere gebruiker](https://community.home-assistant.io/t/solaredge-modbus-multi-switching-from-wifi-to-lan-doesnt-connect-anymore/835229) na een update. Met scherm: *Communication*, *LAN Conf*, *Modbus TCP*. Zonder scherm: *Site Communication*, *Modbus TCP*, in het menu dat je installateur gebruikt. [Home Assistant beschrijft](https://www.home-assistant.io/integrations/solaredge_modbus/) hoe je daar komt.

Verander in dat menu niets anders, want er staan ook instellingen voor het stroomnet. Kom je er niet in of twijfel je, vraag je installateur dan om Modbus TCP aan te zetten.

Probeer het overdag, als de panelen stroom leveren.

## Als het niet lukt

Staat er *Koppeling nakijken* bij een apparaat, tik het dan aan. Onder *Let op* staat wat er mis is. *Waarschijnlijk uit* betekent alleen dat het apparaat niet antwoordt.

## Altijd aan op een kleine computer

Voorbeeld voor Linux, in `/etc/systemd/system/wattf.service`:

```ini
[Unit]
Description=WattF
After=network-online.target

[Service]
WorkingDirectory=/opt/wattf
Environment=HOST=0.0.0.0
ExecStart=/usr/bin/npm start
Restart=always
User=wattf

[Install]
WantedBy=multi-user.target
```

De code voor een nieuw toestel vraag je op die computer op met `curl -s http://localhost:4780/api/code`. Hij verandert bij elke start. Raak je een toestel kwijt, meld het dan af bij Instellingen, **Toegelaten toestellen**.
