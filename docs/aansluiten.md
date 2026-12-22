# Je eigen huis aansluiten

WattF leest alleen uit. Zodra je het eerste apparaat verbindt, stopt de voorbeeldwoning en leest WattF de apparaten die jij daarin zet. Apparaten die je weglaat, benadert WattF niet.

```sh
npm run connect
```

WattF vraagt welk apparaat je wilt verbinden en wat daarvoor nodig is, leest het één keer uit en bewaart het pas als dat lukt. Herhaal dit per apparaat en start WattF daarna opnieuw. Begin met de slimme meter, dan klopt het bedrag op het scherm Nu.

Adressen vind je in de app van je router. Geef elk apparaat daar een vast adres. Sneller kan ook: `npm run connect -- lampen <adres>`.

Namen, je eigen plaats voor het weer (`location`) en het vermogen van je panelen (`solarKwp`) pas je aan in `data/config.json`. Alle mogelijkheden staan in `config.example.json`. Een apparaat zonder `link` staat wel in de lijst, maar als niet gekoppeld.

## Per apparaat

| Apparaat | Wat je eerst doet |
|---|---|
| HomeWizard P1-meter of meetstekker | Zet in de HomeWizard-app bij de meter *Lokale API* aan. Kan dat niet, dan vraagt WattF je om de knop op het apparaat in te drukken |
| SolarEdge | Modbus TCP moet aanstaan in de omvormer. Dat staat standaard uit, soms moet je installateur het doen. De omvormer accepteert maar één verbinding tegelijk, dus niet samen met Home Assistant |
| Philips Hue | Je drukt op de ronde knop van de bridge |
| Hue Sync Box | Je houdt de knop ongeveer drie seconden ingedrukt |
| Bosch-vaatwasser | Maak een gratis account op developer.home-connect.com, registreer een applicatie met *Device Flow*. WattF vraagt de client-id en geeft je een code om in te loggen bij Bosch |
| Daikin-airco | Alleen het adres. WattF probeert de oude en de nieuwe lokale verbinding. Werken beide niet, kies dan *Airco via Home Assistant* |
| LG-tv | Zet de tv aan en accepteer het verzoek op het scherm |
| PlayStation 5 | Alleen het adres |
| Warmtepomp, boiler, Apple TV en al het andere | Via Home Assistant. Maak in je profiel een toegangstoken. Warmtepomp, boiler en Apple TV kies je daarna uit een lijst, andere apparaten zet je zelf in `data/config.json` |
| Wasmachine, droger, computer, airfryer, oude tv (`oldtv`) | Met een meetstekker. Controleer eerst of de stekker het vermogen aankan. Kijk bij een droger ook in de handleiding: Miele verbiedt daar een schakelbaar stopcontact |

Sleutels komen in `data/`. Deel die map met niemand.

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
