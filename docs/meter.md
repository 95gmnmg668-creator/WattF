# Je eigen verbruik zien

WattF leest je HomeWizard P1-meter en laat op het scherm zien wat je nu verbruikt en wat dat kost. Dat draait op je Mac. Op je iPhone kijk je mee, op dezelfde wifi.

## Wat WattF wel en niet doet

- WattF leest alleen de P1-meter. Andere apparaten benadert het niet, en het zoekt ook niet in je netwerk.
- WattF vraagt alleen gegevens op. Het verandert niets aan de meter.
- Lezen gebeurt alleen zolang het scherm ergens open is. Twee minuten nadat het laatste scherm dicht is, stopt het vanzelf.
- Je metingen blijven op je Mac, in de map `data/meter`. Alleen prijzen en weer komen van internet.
- Het scherm opent alleen op je Mac en op je eigen netwerk. Wie op je wifi zit, kan meekijken.

## Eén keer klaarzetten

1. Installeer [Node.js](https://nodejs.org) voor macOS.
2. Download [WattF](https://github.com/95gmnmg668-creator/WattF/archive/refs/heads/claude/project-thread-w7d2iu.zip) en dubbelklik op het bestand.
3. Zet in de HomeWizard-app *Lokale API* aan: **Instellingen**, **Meters**, je P1-meter. Staat hij al aan, dan hoef je niets te doen.
4. Zoek het IP-adres van de P1-meter op in je router. Bij een FRITZ!Box staat het op `fritz.box` onder **Thuisnetwerk**, **Netwerk**. De naam begint meestal met `p1meter`.
5. Open **Terminal**. Typ `cd` en een spatie, sleep de map van WattF in het venster en druk op Enter.
6. Typ `npm install` en druk op Enter.

## Starten

Typ in hetzelfde venster `npm run meter` en druk op Enter. De eerste keer vraagt WattF het IP-adres. Daarna staan er twee adressen: één voor je Mac en één voor je iPhone. Open dat laatste in Safari op je iPhone.

Vraagt je Mac of Terminal je lokale netwerk mag gebruiken, of Node verbindingen mag ontvangen, kies dan **Sta toe**. Anders kan WattF de meter niet lezen of kan je iPhone het scherm niet openen.

WattF als icoon op je beginscherm zetten staat in [de stappen voor een Mac](mac.md#als-app-op-je-iphone).

## Stoppen

Druk in Terminal op Control en C, of sluit het venster. Dan wordt er niets meer gelezen. Wil je alles weg, gooi dan de map van WattF in de prullenmand.

## Overdag met zonnepanelen

De P1-meter ziet alleen wat er door de meter gaat. Leveren je panelen stroom, dan staat er daarom *Van het net* of *Naar het net* in plaats van je verbruik. Als het donker is, klopt je verbruik wel precies.
