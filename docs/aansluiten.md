# Je eigen huis aansluiten

WattF leest alleen uit. Zodra je `data/config.json` aanmaakt, stopt de voorbeeldwoning en leest WattF de apparaten die jij daarin zet. Apparaten die je weglaat, benadert WattF niet.

1. Kopieer `config.example.json` naar `data/config.json`.
2. Laat alleen de apparaten staan die je wilt aansluiten. Begin met de slimme meter, dan klopt het bedrag op het scherm Nu.
3. Vul de adressen in. Die vind je in de app van je router. Geef elk apparaat daar een vast adres.
4. Start WattF opnieuw.

Zet bij `location` je eigen plaats voor het weer en bij `solarKwp` het vermogen van je panelen. Een apparaat zonder `link` staat wel in de lijst, maar als niet gekoppeld.

## Per apparaat

| Apparaat | Wat je eerst doet |
|---|---|
| HomeWizard P1-meter of meetstekker | Zet in de HomeWizard-app bij de meter *Lokale API* aan. Zonder die knop: `npm run pair -- homewizard <adres>` |
| SolarEdge | Modbus TCP moet aanstaan in de omvormer. Dat staat standaard uit, soms moet je installateur het doen. De omvormer accepteert maar één verbinding tegelijk, dus niet samen met Home Assistant |
| Philips Hue | `npm run pair -- hue <adres>` en druk op de knop van de bridge |
| Hue Sync Box | `npm run pair -- syncbox <adres>` en houd de knop ingedrukt |
| Bosch-vaatwasser | Maak een gratis account op developer.home-connect.com, registreer een applicatie met *Device Flow* en voer uit: `npm run pair -- dishwasher <client-id>` |
| Daikin-airco | Alleen het adres. WattF probeert de oude en de nieuwe lokale verbinding |
| LG-tv | Zet de tv aan, voer uit: `npm run pair -- tv <adres>` en accepteer het verzoek op de tv |
| PlayStation 5 | Alleen het adres |
| Warmtepomp, boiler, Apple TV en al het andere | Via Home Assistant. Maak in je profiel een toegangstoken en vul de namen van de entiteiten in |
| Wasmachine, droger, computer, airfryer, oude tv (`oldtv`) | Met een meetstekker. Controleer eerst of de stekker het vermogen aankan |

Sleutels komen in `data/`. Deel die map met niemand.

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
