# WattF starten op een Mac

Je hoeft niet te kunnen programmeren. Reken op één keer installeren, daarna start je WattF met één regel. WattF begint met een voorbeeldwoning en maakt geen verbinding met apparaten in je huis.

## Eén keer installeren

1. Ga naar [nodejs.org](https://nodejs.org), download de versie voor macOS en open het bestand. Klik door tot de installatie klaar is.
2. Open [WattF op GitHub](https://github.com/95gmnmg668-creator/WattF). Klik op de groene knop **Code** en dan op **Download ZIP**.
3. Dubbelklik op het gedownloade bestand. Er verschijnt een map met een naam die begint met **WattF**.
4. Open het programma **Terminal**. Je vindt het door op Command en de spatiebalk te drukken en `Terminal` te typen.
5. Typ `cd` en een spatie. Sleep de map WattF in het venster en druk op Enter.
6. Typ `npm install` en druk op Enter. Wacht tot je weer kunt typen.

## Starten

1. Typ `npm start` en druk op Enter.
2. Staat er *WattF draait op*, open dan [localhost:4780](http://localhost:4780) in je browser.

Laat het venster van Terminal open zolang je WattF gebruikt. Stoppen doe je met Control en C.

De volgende keer doe je stap 4 en 5 opnieuw en daarna `npm start`.

## Ook op je tablet

Start met `HOST=0.0.0.0 npm start`. Vraagt je Mac of Node verbindingen mag ontvangen, kies dan **Sta toe**. In Terminal staat het adres dat je op de tablet opent. De tablet moet op hetzelfde netwerk zitten en je Mac moet aan blijven.

## Als het niet lukt

| Wat je ziet | Wat je doet |
|---|---|
| `command not found: npm` | Installeer Node.js zoals in stap 1, sluit Terminal en open het opnieuw |
| `Could not read package.json` | Je zit in de verkeerde map. Doe stap 5 opnieuw |
| `Poort 4780 is al in gebruik` | WattF draait al in een ander venster. Open [localhost:4780](http://localhost:4780) |

Je eigen apparaten verbinden is een aparte stap: [je eigen huis aansluiten](aansluiten.md).
