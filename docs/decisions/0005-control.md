# ADR 0005: Hoe bedienen er later in komt
Status: voorstel, voor issue #3. Gebouwd voor de vaatwasser en als losse proef voor lampen. De vaatwasser staat standaard uit. Eén start op een echte machine is gelukt, de regel zelf is getest met een nagebootste machine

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

Er is geen startknop op het scherm, want aanmelden op de tablet bestaat nog niet.

## Lampen, nu alleen als proef

`npm run lampen` zet één lamp aan of uit nadat iemand die lamp heeft gekozen en *ja* heeft getypt. WattF schakelt nooit vanzelf een lamp en het scherm heeft er geen knop voor. Een lamp zonder verbinding krijgt geen opdracht. Elke opdracht gaat één keer weg en telt pas als gelukt wanneer de bridge de nieuwe stand meldt. Stappen: [lampen.md](../lampen.md).

Volgorde van klein naar groot risico: lampen, vaatwasser later starten, airco, boiler binnen vaste grenzen, omvormer als laatste.
