# Doorrekenen van automatismes (tussenstand, 22 december 2026)

Rekent uit wat automatismes opleveren in een verzonnen huis, met echte uurprijzen en echt weer. Er wordt niets bediend.
Starten: `node research/report.ts` (duurt nu minuten). `shared/store.ts`, `shared/schedule.ts` en `shared/heat.ts` zijn de rekenmotor.

Eerste uitkomsten, regels van 2027, 17 december 2025 tot en met 16 december 2026, 5 kWp zon, euro per jaar. Nog niet nagekeken en nog zonder tests:
boiler op goedkoopste uur in nacht en dag 132, vooruit plannen 151; verwarming binnen een halve graad schuiven 59; vaatwasser klaar om 17:00 61, klaar om 07:00 19; was op timer 31; omvormer begrenzen op eigen verbruik 23, helemaal pauzeren 2; nachtverlaging -58; alles samen 309. Zien de apparaten elkaar niet, dan 8 minder.

## Nog te doen
- [ ] Rapport sneller maken (parallel), tabel met andere huizen, contracten en jaren 2024 en 2025 afmaken, uitkomsten nakijken
- [ ] Goedkoopste uur per weertype (research/hours.ts), ook voor "koud en 6 uur 's ochtends"
- [ ] Echte dagen naspelen: extreme piek, vorst, negatieve prijzen
- [ ] Legionellacyclus op een goedkoop moment, weg en vakantie, airco als bijverwarming, tv en andere kleine verbruikers
- [ ] Tests voor store, schedule en heat; typecheck en lint
- [ ] Overzicht schrijven: alle regels, combinaties, grenzen, bronnen en licenties
- [ ] Nagaan of teruglevering vanaf 2027 met of zonder btw wordt vergoed (shared/tariff.ts rekent met btw)

## Vondsten om te verwerken
- SolarEdge heeft zelf "Negatieve Tariefoptimalisatie" in mySolarEdge. Die pauzeert de productie helemaal, dus ook voor eigen verbruik.
- RIVM: boiler thuis op ten minste 60 graden. WattF schuift dus alleen het moment en verlaagt niets.
- Daikin: cloudlimiet rond 200 opdrachten per dag. Het elektrische element kan aanslaan vanaf ongeveer 54 graden (ervaring op Homey-forum).
- Kassa: droger alleen gebruiken als je thuis en wakker bent.
- ACM-ontwerpbesluit: tijdsafhankelijk nettarief vanaf 2029, winteravond 18 tot 22 uur het duurst, zomermiddag 11 tot 17 uur gratis.
- Gelezen: ZenMaster (GPL-3.0), PV-Excess-Control en PumpSteer (AGPL-3.0), solar_optimizer, SF-Flux, SmartStart, open-energy-planner, heatpump_optimizer, ha-vitvaror-elpris, EMHASS. Alleen ideeën gebruikt, geen code.
