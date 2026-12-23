# ADR 0005: Hoe bedienen er later in komt
Status: voorstel, voor issue #3. Gebouwd voor de vaatwasser, voor lampen, voor het uitzetten van LG-tv's en voor Daikin. De vaatwasser staat standaard uit. Eén start op een echte machine is gelukt, de regel zelf is getest met een nagebootste machine

Koppelingen kunnen alleen lezen: de interface `Adapter` heeft geen manier om te schrijven. Bedienen staat apart in `server/control`, zodat lezen nooit per ongeluk iets verandert.

Een opdracht heeft een id, een apparaat, een gecontroleerde waarde, een afzender (mens of regel), een vervaltijd en een status: gevraagd, verstuurd, bevestigd, mislukt of verlopen. Pas als het apparaat de nieuwe stand zelf meldt, is een opdracht bevestigd. Het scherm toont nooit iets als gelukt zonder die bevestiging.

Voorwaarden:
- Per apparaat uitdrukkelijk aanzetten, standaard uit.
- Vaste grenzen per soort apparaat in code. Legionellapreventie, minimumtemperaturen en beveiligingen van de fabrikant kan WattF niet aanpassen.
- Geen opdracht op basis van verouderde gegevens, en geen automatische herhaling van opdrachten die niet zonder gevolg twee keer kunnen.
- Handmatig ingrijpen wint altijd, en er is een logboek.
- Aanmelden op de tablet voordat bedienen kan, zodat niet iedereen op het thuisnetwerk iets kan starten. Een code per toestel is er nu.

## Wat er nu is: de vaatwasser

- Alleen als `control` in `data/config.json` op `true` staat. `npm run connect` vraagt het, en Enter betekent nee. Zonder ja vraagt WattF bij Bosch ook het recht niet aan.
- Drukken op *Start op afstand* is de toestemming, voor één beurt. WattF moet die knop van uit naar aan zien gaan. Staat hij altijd aan, of stond hij al aan toen WattF startte, dan doet WattF niets.
- WattF wacht eerst enkele minuten, zodat iemand hem zelf kan starten. Zelf starten op de machine kan altijd.
- Daarna kiest WattF het goedkoopste moment voordat hij klaar moet zijn. Scheelt wachten minder dan tien cent, dan start hij meteen. Tussen 23:00 en 07:00 start hij niet, tenzij dat in de instellingen aanstaat.
- Vlak voor het versturen leest WattF de machine opnieuw. Elke opdracht gaat één keer weg. Komt er geen antwoord, dan kijkt WattF wat de machine zelf meldt.
- Annuleer je op de machine, dan blijft WattF eraf tot de knop opnieuw is ingedrukt.
- De laatste 200 opdrachten staan in `data/commands.json`, de laatste ook op het scherm bij het apparaat.

Er is voor de vaatwasser nog geen startknop op het scherm.

## Lampen

- Alleen als iemand het aanzet, met `npm run meter -- lampen` of `control` bij de lampen in `data/config.json`.
- WattF schakelt nooit vanzelf een lamp. Er is altijd iemand die tikt, op een toestel dat de toegangscode heeft gehad. Op de computer waarop WattF draait is die code niet nodig, net als bij de rest van WattF.
- Het scherm toont de kamers uit de Hue-app, met per kamer één knop en daarin de losse lampen. Zones staan eronder, maar alleen als ze lampen anders combineren dan een kamer. Brandt er in een groep iets, dan zet de knop alles uit. Anders zet hij alles aan.
- Stekkers schakelt WattF niet, want daar kan van alles achter zitten. Zit er een stekker in een zone, dan schakelt WattF de lampen eromheen los.
- Elke opdracht gaat één keer weg. De knop gaat pas om als de bridge de nieuwe stand meldt.

## Daikin: airco's, verwarming en boiler

- Eén schakelaar bij Instellingen voor alles wat via Daikin gekoppeld is, standaard uit.
- WattF doet dit nooit vanzelf. Er is altijd iemand die tikt.
- Alleen een airco kan aan en uit. Van de verwarming en de boiler kan alleen de temperatuur anders, binnen vaste grenzen in `server/adapters/onecta.ts` en die van Daikin zelf. Voor aan en uit van die twee bestaat geen opdracht.
- Een verse lezing vlak voor de opdracht, één keer versturen, en daarna lezen of het is gelukt. Eén opdracht tegelijk per apparaat.
- Bij minder dan vijf verzoeken over stuurt WattF niets, want dan is niet meer te zien of het lukt.

## LG-tv's

- Alleen uitzetten. Er is geen code om een tv aan te zetten.
- Per tv aanzetten, met `npm run meter -- tv`, `npm run connect -- tv` of `control` bij de tv in `data/config.json`. Enter betekent nee.
- Er is altijd iemand die tikt, op een toestel dat de toegangscode heeft gehad.
- Vlak voor het versturen leest WattF de stand. Staat de tv al uit of is de stand onbekend, dan gaat er niets weg, want dezelfde opdracht kan een tv in stand-by aanzetten.
- Nog niet op een echte tv getest.

Volgorde van klein naar groot risico: lampen, vaatwasser later starten, airco, boiler binnen vaste grenzen, omvormer als laatste.
