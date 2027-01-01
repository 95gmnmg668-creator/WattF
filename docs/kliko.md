# Kliko-melding

WattF zegt op het scherm Nu welke kliko buiten moet. De melding staat er vanaf 17:00 de avond ervoor tot 09:00 op de dag zelf, of tot iemand op **Staat buiten** tikt. ’s Avonds is hij rustig en donker. Op de ochtend zelf wordt hij wit, want dan is het de laatste kans.

Vanaf 15:00 op de ophaaldag vraagt WattF om de kliko weer binnen te halen. Die melding blijft staan tot iemand op **Staat binnen** tikt, hooguit een week. Moet er die avond ook een andere kliko buiten, dan gaat die melding voor.

## De dagen invullen

1. Open **Instellingen**, zoek **Kliko-dagen** en tik op **Plak lijst**.
2. Plak een regel per ophaaldag en tik op **Bewaar**. De data hieronder zijn verzonnen:

   ```
   2030-01-14 restafval
   2030-01-17 GFT
   ```

- Een datum als `14-01-2030` mag ook.
- WattF kent restafval, GFT, PMD en papier.
- Klopt een regel niet, dan zegt WattF welke. De vorige lijst blijft dan staan.
- Een nieuwe lijst vervangt de oude helemaal. Is de laatste dag voorbij, dan vraagt WattF om een nieuwe.

## Waar de dagen blijven

Ophaaldagen verraden waar iemand woont. Ze staan alleen in `data/meter/kliko.json` op je eigen computer, en die map gaat niet naar GitHub. Zet ze ook niet in een issue of schermafbeelding.

## Grenzen

- De melding staat alleen op een scherm waar WattF open is. Je iPhone krijgt geen pushbericht.
- WattF haalt niets op bij de gemeente. Verschuift een dag, bijvoorbeeld rond een feestdag, dan moet je de lijst zelf aanpassen.
