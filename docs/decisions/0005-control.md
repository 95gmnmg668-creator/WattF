# ADR 0005: Hoe bedienen er later in komt
Status: voorstel, voor issue #3. Nog niet gebouwd

Koppelingen kunnen nu alleen lezen: de interface `Adapter` heeft geen manier om te schrijven. Bedienen wordt een aparte interface, zodat lezen nooit per ongeluk iets verandert.

Een opdracht heeft een id, een apparaat, een gecontroleerde waarde, een afzender (mens of regel), een vervaltijd en een status: gevraagd, verstuurd, bevestigd, mislukt of verlopen. Pas als het apparaat de nieuwe stand zelf meldt, is een opdracht bevestigd. Het scherm toont nooit iets als gelukt zonder die bevestiging.

Voorwaarden:
- Per apparaat uitdrukkelijk aanzetten, standaard uit.
- Vaste grenzen per soort apparaat in code. Legionellapreventie, minimumtemperaturen en beveiligingen van de fabrikant kan WattF niet aanpassen.
- Geen opdracht op basis van verouderde gegevens, en geen automatische herhaling van opdrachten die niet zonder gevolg twee keer kunnen.
- Handmatig ingrijpen wint altijd, en er is een logboek.
- Aanmelden op de tablet voordat bedienen kan, want nu mag iedereen op het thuisnetwerk het scherm openen.

Volgorde van klein naar groot risico: lampen, vaatwasser later starten, airco, boiler binnen vaste grenzen, omvormer als laatste.
