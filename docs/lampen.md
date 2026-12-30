# Lampen aan en uit

Voor lampen van Philips Hue, met een Hue Bridge.

## Op het scherm

1. Draait WattF nog, druk dan in Terminal op Control en C.
2. Typ `npm run meter -- lampen` en druk op Enter. Heb je de proef hieronder al gedaan, dan kent WattF de bridge en hoef je niets in te vullen. Anders vraagt WattF het adres en druk je één keer op de ronde knop.
3. Open op het scherm **Apparaten** en dan **Verlichting**.

Je ziet eerst de verdiepingen: **Beneden**, **Boven**, **Zolder** en **Buiten**, elk met één knop. Tik op de naam voor de kamers van die verdieping. Die komen uit de Hue-app, met het aantal lampen en één knop per kamer. Brandt er iets, dan gaat alles uit. Anders gaat alles aan. Tik op de naam voor de losse lampen. Heeft een kamer één lamp, dan is de knop die lamp.

Heb je in de Hue-app ook zones gemaakt die lampen anders combineren, dan staan die onder de kamers van hun verdieping. Een zone over meer verdiepingen staat bij de lampenknop op **Nu**, als je die langer ingedrukt houdt.

Branden de lampen in een kamer al zes uur of langer, dan kan dat op het scherm Nu staan. Met *Doe uit* gaan de lampen in die kamers uit, met *Laat maar aan* zie je het die dag niet meer. Lampen buiten doen niet mee.

### Kamers indelen

Kies één keer bij **Verlichting**, **Kamers indelen**, op welke verdieping elke kamer is. In de Hue-app verandert er niets. Heb je daar een zone die Beneden heet, dan neemt WattF die alvast over, net als kamers buiten en kamers met zolder in de naam. Een nieuwe kamer staat onder **Nog niet ingedeeld** tot je hem een plek geeft. Je kunt er ook invullen van wie een kamer is. De keuze blijft op je eigen computer, in de map `data`.

### Alles beneden in één keer uit

Er staat op het scherm **Nu** een rond knopje met een lampje voor alle lampen beneden. Het knopje zelf blijft doorzichtig, alleen de ring laat zien wat er aan staat. Die geeft aan hoeveel lampen er in het hele huis branden, dus ook boven en op zolder, en is vol als ze allemaal aan zijn. Lampen buiten en lampen zonder stroom tellen niet mee. Dezelfde knop staat bij **Verlichting**. Uit zet alles uit wat beneden brandt. Aan zet dezelfde lampen weer aan die je daar het laatst uitzette. Heeft nog niemand ze zo uitgezet, dan gaan alle lampen beneden aan.

De andere verdiepingen werken net zo. Lampen buiten gaan alleen aan of uit met de knop van **Buiten**.

### Kleur, helderheid en thema's

Een kamer heeft de kleur van het licht dat er brandt. Branden er meer kleuren, ook binnen één lichtstrip, dan zie je die op de kaart en de schuif in elkaar overlopen.

Tik op een kamer of een lamp. Je ziet alleen wat die lampen kunnen: helderheid, wit van warm tot koel, en kleuren. Bij een kamer veranderen alleen de lampen die branden. Brandt er niets, dan gaan ze allemaal aan.

Onder de kamer staan de thema's die je in de Hue-app aan die kamer hebt toegevoegd, ook de thema's die de hele dag meelopen. Een tik zet er een aan. Heeft een thema meer kleuren, dan kun je die laten bewegen.

Nieuwe thema's kies en maak je in de Hue-app. Daarna staan ze vanzelf ook in WattF. Een thema dat ook een slimme stekker schakelt, laat WattF weg.

### De ronde knopjes op Nu

Naast de lampen kunnen er knopjes staan voor de vaatwasser en een airco, hooguit vier samen. Zet ze aan en uit bij **Instellingen**, **Knoppen op Nu**. Op een smal scherm, zoals een telefoon, staan ze achter de drie puntjes rechtsonder in de tekening.

- **Lampen beneden**: houd je hem langer ingedrukt, dan verschijnen de verdiepingen met hun kamers ernaast, elk met één tik aan of uit.
- **Vaatwasser**: de eerste tik kijkt of hij kan starten en zegt anders wat er mist. Pas de tweede tik start, altijd op Auto met Extra droog. Tik je binnen tien seconden niet nog eens, dan gebeurt er niets. Houd je hem langer ingedrukt, dan zie je de andere programma's. Ook die starten pas na twee tikken, met Extra droog als het programma dat heeft. Loopt hij, dan staat de resterende tijd in het knopje en opent een tik het apparaat.
- **Airco**: aan en uit. Per airco kies je of zijn knopje er altijd staat, alleen in de zomer (mei tot en met september) of nooit. Een airco boven staat er vanzelf alleen in de zomer. Van mei tot en met september gaat hij koelen, daarbuiten verwarmen. Bij **Instellingen**, **Airco aanzetten**, kies je een vaste stand. Wil je een keer iets anders, houd het knopje dan langer ingedrukt en kies **Verwarmen** of **Koelen**. Dit knopje is er alleen als **Daikin bedienen** aanstaat.

WattF schakelt nooit vanzelf. Slimme stekkers staan er niet bij, want WattF weet niet wat erachter zit. De volgende keer is `npm run meter` genoeg. De bridge wordt alleen gelezen zolang het scherm ergens open is.

De knoppen zijn getest met een nagebootste bridge.

## Eerst één lamp proberen

Hiermee kijk je of WattF je lampen van Philips Hue kan schakelen. Jij kiest de lamp, en er verandert pas iets als je *ja* typt.

### Wat WattF wel en niet doet

- WattF praat alleen met de Hue Bridge op het adres dat jij invult.
- Het leest de namen en standen van al je lampen, en schakelt alleen de lamp die jij kiest. Eerst naar de andere stand, daarna terug.
- De sleutel, het adres en een lijst met opdrachten blijven op je Mac, in de map `data/lampen`.
- Op 23 december 2026 gelukt met een echte bridge en één lamp.

### Stappen

1. Zoek het IP-adres van de bridge op in de Hue-app bij de instellingen van je bridge, of in je router.
2. Open **Terminal**, ga naar de map van WattF en typ `npm run lampen`. WattF zelf mag intussen blijven draaien in een ander venster.
3. Vul het adres in.
4. Druk op de ronde knop van de bridge als WattF erom vraagt. Je hebt daar een minuut voor.
5. Kies een lamp met het nummer of de naam en typ `ja`. Kijk of de lamp verandert.
6. Typ nog een keer `ja`, dan gaat de lamp terug.

Druk je bij een vraag alleen op Enter, dan stopt de proef.

## Als het niet lukt

| Wat je ziet | Wat je doet |
|---|---|
| `op dit adres zit geen Hue Bridge` | Kijk het adres na |
| `geen antwoord op dit adres` | Kijk het adres na, en of je Mac op hetzelfde netwerk zit. Vraagt je Mac of Terminal je lokale netwerk mag gebruiken, kies dan **Sta toe** |
| `de knop is niet op tijd ingedrukt` | Begin opnieuw en druk binnen een minuut |
| `geen verbinding` achter een lamp | De schakelaar van die lamp staat waarschijnlijk uit |

Wil je de koppeling weg, stop WattF, gooi de map `data/lampen` weg en start opnieuw met `npm run meter`.
