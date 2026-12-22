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
| Wasmachine, droger, computer, airfryer, oude tv (`oldtv`) | Met een meetstekker. Controleer eerst of de stekker het vermogen aankan |

Sleutels komen in `data/`. Deel die map met niemand.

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
