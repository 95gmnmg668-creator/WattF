# Sparverslag — energiebeheer, 3 december 2026

**Status: exploratief / geen productbesluit.** Dit is een verzameling observaties, ideeën en onderzoeksvragen uit een sparsessie. Geen vastgestelde requirements, roadmap, architectuur of implementatieopdracht. Voorlopig ontwikkelen voor eigen gebruik; generieke onboarding is geen noodzakelijke eerste stap.

## Praktijkexperiment
Op een dag met uitzonderlijk hoge dynamische tarieven (piek circa €1,19/kWh) werd het huishoudelijk verbruik bewust geminimaliseerd. Een 300 L warmwaterboiler werd rond 05:30 met boost opgewarmd tot een ingesteld doel van 60 °C, waarna boost werd uitgezet en het setpoint tijdelijk naar 47 °C ging (normaal 50 °C). De thermostaat was de avond ervoor op 18,5 °C gezet; binnen was het omstreeks 16:15 nog 19,5 °C bij circa 8 °C buiten. Entertainment en verlichting werden overdag beperkt; warm water werd wel gebruikt. Om 16:15 circa 6 kWh huisverbruik, 5,4 kWh netafname en 0,8 kWh PV-productie volgens de besproken metingen. Een eerdere dure dag had circa 31,8 kWh netafname en €14,93 kosten, maar is geen vergelijkbare controledag.

Hypothese: thermische flexibiliteit en verschuiving van grootverbruik kunnen kosten drukken met behoud van comfort. Geen bewezen besparing: weersinvloed, gedrag, boost/hulpverwarming, herstelverbruik de volgende dag en werkelijke uurkosten moeten worden meegenomen. Een indicatief onderzoeksdoel van €150–350 per jaar werd besproken, niet gevalideerd.

## Idee: energieassistent
- Contractonafhankelijk inzicht in productie, zelfverbruik, netafname, teruglevering en kosten.
- Adviezen op basis van prijsforecast, weer, PV, historische metingen en beschikbare apparaatstatus.
- Eventueel autonoom plannen binnen toestemming en comfortgrenzen; inzicht, advies en aansturing zijn afzonderlijke niveaus.
- Dynamische PV-begrenzing bij ongunstige terugleverprijzen, met behoud van eigen verbruik; niet standaard op een vast percentage.
- Kleine ingrepen alleen wanneer de opbrengst opweegt tegen de hinder. Dimmen van ledverlichting kan financieel verwaarloosbaar zijn.

## Idee: apparaten leren kennen
P1 toont zelfs kleine vermogensveranderingen, maar een piek detecteren is geen identificatie. P1 meet nettovermogen; PV en andere actieve apparaten kunnen herkenning verstoren.
- Eén verplaatsbare energiemeetstekker als referentie voor gelijktijdige P1-metingen, alleen wanneer stekker en apparaatbelasting compatibel zijn.
- Doorlopende kalibratie: apparaat selecteren, meting starten/stoppen, gebruiksscenario labelen, meerdere cycli bewaren en vergelijken.
- Voor eenvoudige apparaten mogelijk eerst P1-baseline en aan/uit-metingen; voor complexere apparaten afzonderlijke meting.
- Scenario's: airfryer (friet/frikandellen, temperatuur, duur, manden); wasmachine (30/40/60 °C); droger (standaard, kreukvrij, behoedzaam); vaatwasserprogramma's; tv kijken versus gaming met PS5 of streaming met Apple TV; pc idle/gebruik/gaming; Hue-scènes.
- Slimme integraties kunnen status/context leveren, ook als zij geen werkelijk energieverbruik meten. Niet-slimme apparaten blijven bruikbaar in advies.
- Mogelijke latere patroonherkenning (NILM), inclusief onbekende en overlappende patronen; onderscheid tussen gemeten, gerapporteerd, geschat en onbekend. Geen garantie dat programma's of apparaten uniek herkenbaar zijn.
- Ook zonder automatische herkenning zijn gemeten programmakosten nuttig. Geen verplichting om het hele huis vooraf te kalibreren.

## Idee: menselijke controle en verklaarbaarheid
De gebruiker is gatekeeper. Besproken opties: alleen advies, eenmalige toestemming en vooraf begrensde doorlopende toestemming. Mogelijke schuifjes voor comfort versus besparen, minimale kamertemperatuur en toegestane dimming. Verlichting niet zomaar uitschakelen; eventueel dimmen met expliciete toestemming. Toon waarom een actie plaatsvond, aanleiding, grenzen, wijziging en verwachte/werkelijke opbrengst indien bekend. Mogelijkheid om terug te draaien, te pauzeren of toestemming in te trekken.

Veiligheidszorgen uit de sessie: geen onbeperkte boilertemperatuur, fabrikantbeveiligingen en legionellacyclus intact laten, onafhankelijke technische grenscontrole, opdracht en herstel verifiëren, bij onbetrouwbare data geen nieuwe opdrachten, logboek en handmatige override. Exacte veilige temperaturen en desinfectie-instellingen zijn nog niet gevalideerd; het tijdelijke 47 °C-setpoint uit het experiment is geen aanbevolen structurele instelling. Herstel bij netwerkuitval vereist een aantoonbaar werkend mechanisme.

## Open technisch onderzoek
- HomeWizard P1 en meetstekker: API, resolutie, tijdsynchronisatie, historie en export.
- SolarEdge: productie uitlezen, Modbus/export limitation, veilige en betrouwbare begrenzing.
- Daikin Altherma en Perfera: beschikbare status, temperatuur, setpoint, boost en herstel; API-limieten en desinfectiegedrag.
- Bosch Home Connect, LG webOS, Apple TV en Hue: exacte mogelijkheden per model; Miele-wasmachine/droger zonder slimme functies.
- Home Assistant als mogelijke integratielaag, geen gekozen architectuur.
- Werkelijke meetbaarheid van besparingen, onzekerheid van voorspellingen, privacy en betrouwbaarheid van lokale/cloudintegraties.

## Mogelijke vervolgstap (niet besloten)
Eerst echte gegevens verzamelen en technische haalbaarheid aantonen, parallel aan design-first verkenning. Vergelijk meerdere dagen en meet afzonderlijke apparaten. Leg pas daarna productbesluiten, scope en implementatie vast.
