# Je eigen verbruik zien

WattF leest je HomeWizard P1-meter en laat op het scherm zien wat je nu verbruikt en wat dat kost. Dat draait op je Mac. Op je iPhone kijk je mee, op dezelfde wifi.

## Wat WattF wel en niet doet

- WattF leest alleen de P1-meter, en de vaatwasser en je lampen als jij die koppelt. Andere apparaten benadert het niet, en het zoekt ook niet in je netwerk.
- WattF vraagt alleen gegevens op. Het verandert niets aan de meter en kan de vaatwasser in deze stand niet starten. Koppel je je [lampen](lampen.md), dan gaat er alleen een lamp aan of uit als iemand op het scherm tikt.
- Lezen gebeurt alleen zolang het scherm ergens open is. Twee minuten nadat het laatste scherm dicht is, stopt het vanzelf. Alleen een [opname van een apparaat](herkennen.md) die jij zelf start, loopt door tot hij klaar is.
- Je metingen blijven op je Mac, in de map `data/meter`. Alleen prijzen en weer komen van internet.
- Het scherm opent alleen op je Mac en op je eigen netwerk. Een ander toestel moet eerst één keer een code invullen.

## Eén keer klaarzetten

1. Installeer [Node.js](https://nodejs.org) voor macOS. Heb je macOS 13.4 of ouder, neem dan versie 22. De nieuwste vraagt macOS 13.5. Versie 22 werkte op macOS 13.0.1.
2. Download [WattF](https://github.com/95gmnmg668-creator/WattF/archive/refs/heads/main.zip) en dubbelklik op het bestand.
3. Zet in de HomeWizard-app *Lokale API* aan: **Instellingen**, **Meters**, je P1-meter. Staat hij al aan, dan hoef je niets te doen.
4. Zoek het IP-adres van de P1-meter op in je router. Bij een FRITZ!Box staat het op `fritz.box` onder **Thuisnetwerk**, **Netwerk**. De naam begint meestal met `p1meter`.
5. Open **Terminal**. Typ `cd` en een spatie, sleep de map van WattF in het venster en druk op Enter.
6. Typ `npm install` en druk op Enter.

## Starten

Typ in hetzelfde venster `npm run meter` en druk op Enter. De eerste keer vraagt WattF het IP-adres. Daarna staan er twee adressen: één voor je Mac en één voor je iPhone. Open dat laatste in Safari op je iPhone.

Je iPhone vraagt dan om een code. Die staat ook in Terminal, achter *Code voor een nieuw toestel*. Dat hoeft per toestel maar één keer, ook als je WattF later opnieuw start. Op je Mac zelf is geen code nodig als je `localhost:4780` opent.

Vraagt je Mac of Terminal je lokale netwerk mag gebruiken, of Node verbindingen mag ontvangen, kies dan **Sta toe**. Anders kan WattF de meter niet lezen of kan je iPhone het scherm niet openen.

WattF als icoon op je beginscherm zetten staat in [de stappen voor een Mac](mac.md#als-app-op-je-iphone).

## Het weer van jouw streek

WattF begint met het weer in het midden van het land. Kies bij Instellingen, **Weer van**, een stad bij jou in de buurt. Je keuze blijft in de map `data` op je Mac. Het blijft een verwachting per uur, dus de lucht buiten kan anders zijn.

## Je vaatwasser erbij

Voor een Bosch-vaatwasser die al in de Home Connect-app staat. WattF kijkt alleen mee.

1. Heb je nog geen *Client ID*, doe dan stap 1 tot en met 3 van [Bosch-vaatwasser koppelen](aansluiten.md#bosch-vaatwasser-koppelen).
2. Draait WattF nog, druk dan in Terminal op Control en C.
3. Typ `npm run meter -- vaatwasser` en druk op Enter. Vul de *Client ID* in.
4. Open de link die WattF toont, vul de code in en log in met het account van je Home Connect-app.

Daarna start WattF gewoon door en staat de vaatwasser bij Apparaten. De volgende keer is `npm run meter` genoeg. De gegevens van de vaatwasser komen via internet, van Bosch. WattF kijkt hooguit elke vier minuten.

Het koppelen in deze stand is alleen met een nagebootste vaatwasser getest.

## Wat je ziet

| Wel | Niet |
|---|---|
| Wat je stroom nu kost, het tarief per uur en de ring | Tips voor de boiler en het douchen. Daarvoor moet WattF de temperatuur van het water kennen |
| Wanneer er een piek komt en hoe lang die duurt | De vraag of de verwarming een halve graad warmer of koeler mag. Daarvoor is de temperatuur in huis nodig |
| Of je beter kunt wachten met de was, de droger en de vaatwasser. WattF rekent met een gemiddeld verbruik | Zonder gekoppelde vaatwasser: het beste tijdstip als hij klaarstaat, en wat je bespaarde |
| De schermen Prijzen en Instellingen | De agendabalk. Die heeft nog geen echte agenda |

## Bijwerken

Je metingen en het IP-adres staan in de map `data`. Die neem je mee.

1. Druk in Terminal op Control en C.
2. Geef in Finder de map **WattF-main** in Downloads de naam **WattF-oud**.
3. Download [de nieuwste WattF](https://github.com/95gmnmg668-creator/WattF/archive/refs/heads/main.zip). Staat er daarna geen map **WattF-main**, dubbelklik dan op het bestand.
4. Open **WattF-oud** en kopieer de map **data** naar **WattF-main**.
5. Typ in Terminal deze drie regels, met na elke regel Enter:

```
cd ~/Downloads/WattF-main
npm install
npm run meter
```

Vraagt WattF om het IP-adres, dan staat de map **data** niet op de goede plek. Druk op Control en C en doe stap 4 opnieuw. Gooi **WattF-oud** weg zodra je metingen er weer zijn. In die map staan ook nog je metingen en sleutels.

Staat WattF nog open op je iPhone, sluit het daar dan en open het opnieuw. Heeft je iPhone nog nooit een code ingevuld, dan vraagt WattF daar nu om.

## Een toestel kwijt

Stop WattF, gooi `access.json` weg uit de map `data/meter` en start WattF opnieuw. Elk toestel moet dan weer één keer de code invullen.

## Stoppen

Druk in Terminal op Control en C, of sluit het venster. Dan wordt er niets meer gelezen. Wil je alles weg, gooi dan de map van WattF in de prullenmand.

## Overdag met zonnepanelen

De P1-meter ziet alleen wat er door de meter gaat. Leveren je panelen stroom, dan staat er daarom *Van het net* of *Naar het net* in plaats van je verbruik. Als het donker is, klopt je verbruik wel precies.
