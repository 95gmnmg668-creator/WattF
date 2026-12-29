# WattF op een Raspberry Pi

Dan staat WattF altijd aan en mag je Mac uit. Je hebt nodig: een Raspberry Pi 4 of 5 (1 GB geheugen is genoeg), een geheugenkaart van 16 GB of meer, en een Mac met een kaartlezer. Een scherm of toetsenbord aan de Raspberry Pi hoeft niet.

Deze stappen zijn nagespeeld op een gewone Linux-computer. Op een echte Raspberry Pi is het nog niet geprobeerd.

## Klaarzetten

**1. De kaart**

Ook als er al een systeem op de kaart staat, maak je hem opnieuw. Alles op de kaart wordt gewist.

1. Installeer [Raspberry Pi Imager](https://www.raspberrypi.com/software/) op je Mac en doe de kaart in de lezer.
2. Kies je Raspberry Pi. Kies bij het systeem **Raspberry Pi OS (other)** en dan **Raspberry Pi OS Lite (64-bit)**. Kies daarna de kaart.
3. Vul in:

| Onderdeel | Wat je invult |
|---|---|
| Hostname | `wattf` |
| Localisation | Amsterdam |
| User | `pi`, met een wachtwoord dat je bewaart in je wachtwoordbeheer |
| Wi-Fi | De naam en het wachtwoord van je wifi. Met een netwerkkabel mag je dit overslaan |
| Remote access | **Enable SSH** aan, met een wachtwoord |

4. Klik op **Write** en wacht tot het klaar is.
5. Doe de kaart in de Raspberry Pi en zet hem aan. De eerste keer duurt een paar minuten.

**2. WattF erop zetten**

Open Terminal op je Mac en plak deze regel:

```
bash <(curl -fsSL https://raw.githubusercontent.com/95gmnmg668-creator/WattF/main/pi/move.sh)
```

Hij zoekt de map `data` in Downloads, `WattF-main`. Staat WattF ergens anders, zet dan een spatie achter de regel en sleep de map `data` erachter. Druk op Enter en beantwoord de vragen. Dit gebeurt er:

- Je metingen, instellingen en inloggegevens gaan rechtstreeks van je Mac naar de Raspberry Pi. Je hoeft niets opnieuw te koppelen.
- De map op je Mac heet daarna `data-verhuisd`, zodat er nooit twee computers met dezelfde inlog van Home Connect of Daikin werken. Dan loggen ze elkaar uit.
- Aan het eind staan er een adres en een code.

**3. Je toestellen**

Open op je iPhone en tablet `http://wattf.local:4780` en vul de code in. Zet WattF [opnieuw op je beginscherm](mac.md#als-app-op-je-iphone) en gooi het oude icoon weg. Stuurt je iPhone de [agenda](agenda.md), koppel die dan opnieuw.

Geef de Raspberry Pi en de P1-meter in je router een vast adres. Werkt alles een paar dagen, gooi dan `data-verhuisd` op je Mac weg. Daar staan nog inloggegevens in.

## Bijwerken

Bij Instellingen staat **Versie**. Is er een nieuwere, dan staat daar een knop **Werk bij**. Zonder tik verandert er niets.

- Het duurt een paar minuten. WattF werkt intussen door en is alleen aan het eind even weg.
- Start de nieuwe versie niet, dan zet de Raspberry Pi de vorige terug en staat dat op het scherm.
- Er wordt alleen iets geplaatst dat op dat moment de nieuwste versie op GitHub is.
- Loopt er een opname van een apparaat, dan moet die eerst klaar zijn.

Dit werkt alleen WattF bij, en Node.js als dat nodig is. Raspberry Pi OS zelf niet. Dat doe je met `sudo apt update && sudo apt full-upgrade`.

## Reservekopie

Een geheugenkaart kan stukgaan. Tik daarom af en toe bij Instellingen, **Reservekopie**, op **Bewaar**. Er staat bij hoe oud de laatste is.

In het bestand zitten je metingen, instellingen en geleerde apparaten. Inloggegevens zitten er niet in, zodat niemand er iets mee kan openen. Wel is eraan te zien wanneer er iemand thuis is.

Terugzetten op een nieuwe kaart: doe stap 1 opnieuw, en zet bij stap 2 een spatie en het bestand achter de regel. De vaatwasser, boiler, zonnepanelen, lampen en tv's moet je dan opnieuw koppelen.

## Stroomuitval

WattF start vanzelf als er weer stroom is. Hij wacht eerst tot de klok gelijkstaat, hooguit vijf minuten. Is de P1-meter later terug, dan blijft WattF het proberen.

## Wat niet op het scherm kan

Typ op je Mac `ssh pi@wattf.local`, en dan:

| Opdracht | Wat het doet |
|---|---|
| `wattf` | Toont het adres en de code voor een nieuw toestel |
| `wattf vaatwasser`, `boiler`, `zonnepanelen`, `lampen`, `tv` of `apparaat` | Koppelt er iets bij. Deze werken zoals bij [de Mac](meter.md) |
| `wattf adres 192.168.x.x` | Verandert het adres van de P1-meter |
| `wattf uitloggen` | Elk toestel moet de code opnieuw invullen. Eén toestel afmelden kan bij Instellingen, **Toegelaten toestellen** |
| `wattf log` | Toont wat WattF meldde |
| `wattf logboek` | Vat fouten en verbroken verbindingen van de laatste week samen. Zet er een aantal dagen achter voor langer |

## Veiligheid

- WattF draait onder een eigen gebruiker en kan zijn eigen bestanden niet veranderen. Een los onderdeel plaatst de versie die jij goedkeurt.
- De geheugenkaart is niet versleuteld. Wie hem meeneemt, kan de inloggegevens lezen.
- Zet de Raspberry Pi niet open naar internet.
- Op elk toestel dat al is toegelaten, staat bij Instellingen de code voor een volgend toestel.
