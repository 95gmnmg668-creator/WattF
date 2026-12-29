# WattF op een Raspberry Pi

Dan staat WattF altijd aan en mag je computer uit. Je hebt nodig:

- een Raspberry Pi 4 of 5 met voeding, 1 GB geheugen is genoeg
- een geheugenkaart van 16 GB of meer, en een kaartlezer. [Zonder kaartlezer](#zonder-kaartlezer) kan soms ook
- een [HomeWizard P1-meter](https://homewizard.com/p1-meter/) aan je slimme meter
- een computer, alleen voor het installeren

Een scherm of toetsenbord aan de Raspberry Pi hoeft niet.

Op een Raspberry Pi 5 met 1 GB is verhuizen vanaf een Mac gelukt, en bijwerken met de knop. Nieuw beginnen en een reservekopie terugzetten zijn alleen nagespeeld op een gewone Linux-computer. Een Raspberry Pi 4 is niet geprobeerd.

## Klaarzetten

**1. De kaart**

Ook als er al een systeem op de kaart staat, maak je hem opnieuw. Alles op de kaart wordt gewist.

1. Installeer [Raspberry Pi Imager](https://www.raspberrypi.com/software/) op je computer en doe de kaart in de lezer.
2. Kies je Raspberry Pi. Kies bij het systeem **Raspberry Pi OS (other)** en dan **Raspberry Pi OS Lite (64-bit)**. Kies daarna de kaart.
3. Vul in:

| Onderdeel | Wat je invult |
|---|---|
| Hostname | `wattf` |
| Localisation | Amsterdam |
| User | `pi`, met een wachtwoord dat je bewaart in je wachtwoordbeheer |
| Wi-Fi | De naam en het wachtwoord van je wifi. Met een netwerkkabel mag je dit overslaan |
| Remote access | **Enable SSH** aan, met een wachtwoord |
| Raspberry Pi Connect | Uit laten |

4. Klik op **Write** en wacht tot het klaar is.
5. Doe de kaart in de Raspberry Pi en zet hem aan. De eerste keer duurt een paar minuten.

**2. De P1-meter**

1. Zet in de HomeWizard-app *Lokale API* aan: **Instellingen**, **Meters**, je P1-meter.
2. Zoek in je router het IP-adres van de P1-meter op. De naam begint meestal met `p1meter`. Geef de P1-meter en de Raspberry Pi daar allebei een vast adres.

**3. WattF erop zetten**

Draait WattF al op je Mac en wil je je gegevens meenemen? Ga dan naar [Verhuizen vanaf je Mac](#verhuizen-vanaf-je-mac).

1. Open Terminal op een Mac, of PowerShell op Windows. Vanaf Windows is het niet geprobeerd. Je computer moet op hetzelfde netwerk zitten.
2. Typ `ssh pi@wattf.local` en druk op Enter. Vraagt hij of je het zeker weet, typ dan `yes`. Vul het wachtwoord uit stap 1 in. Je ziet niet wat je typt.
3. Plak deze regel en druk op Enter:

```
curl -fsSL -o wattf.sh https://raw.githubusercontent.com/95gmnmg668-creator/WattF/main/pi/install.sh && sudo bash wattf.sh
```

4. Het duurt een paar minuten. Vul het IP-adres van de P1-meter in als WattF erom vraagt.

Aan het eind staan er een adres en een code.

**4. Je toestellen**

Open op je telefoon en tablet `http://wattf.local:4780` en vul de code in. Opent dat niet, neem dan het adres met cijfers. Op een iPhone kan WattF [als icoon op je beginscherm](mac.md#als-app-op-je-iphone).

Kies bij **Instellingen** je energiecontract en een stad in de buurt. Apparaten koppel je met de [opdrachten hieronder](#wat-niet-op-het-scherm-kan).

## Verhuizen vanaf je Mac

Doe dit in plaats van stap 3. Open Terminal op je Mac en plak deze regel:

```
bash <(curl -fsSL https://raw.githubusercontent.com/95gmnmg668-creator/WattF/main/pi/move.sh)
```

Hij zoekt de map `data` in Downloads, `WattF-main`. Staat WattF ergens anders, zet dan een spatie achter de regel en sleep de map `data` erachter. Druk op Enter en beantwoord de vragen. Dit gebeurt er:

- Je metingen, instellingen en inloggegevens gaan rechtstreeks van je Mac naar de Raspberry Pi. Je hoeft niets opnieuw te koppelen.
- De map op je Mac heet daarna `data-verhuisd`, zodat er nooit twee computers met dezelfde inlog van Home Connect of Daikin werken. Dan loggen ze elkaar uit.
- Aan het eind staan er een adres en een code.

Zet WattF daarna op je iPhone opnieuw op je beginscherm en gooi het oude icoon weg. Stuurt je iPhone de [agenda](agenda.md), koppel die dan opnieuw. Werkt alles een paar dagen, gooi dan `data-verhuisd` op je Mac weg. Daar staan nog inloggegevens in.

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

Terugzetten op een nieuwe kaart doe je vanaf een Mac: maak de kaart opnieuw zoals in stap 1, en zet bij [Verhuizen vanaf je Mac](#verhuizen-vanaf-je-mac) een spatie en het bestand achter de regel. De vaatwasser, boiler, zonnepanelen, lampen en tv's moet je dan opnieuw koppelen.

## Stroomuitval

WattF start vanzelf als er weer stroom is. Hij wacht eerst tot de klok gelijkstaat, hooguit vijf minuten. Is de P1-meter later terug, dan blijft WattF het proberen.

## Wat niet op het scherm kan

Typ op je computer `ssh pi@wattf.local`, en dan:

| Opdracht | Wat het doet |
|---|---|
| `wattf` | Toont het adres en de code voor een nieuw toestel |
| `wattf vaatwasser`, `boiler`, `zonnepanelen`, `lampen`, `tv` of `apparaat` | Koppelt er iets bij. Deze werken zoals bij [de Mac](meter.md) |
| `wattf adres 192.168.x.x` | Verandert het adres van de P1-meter |
| `wattf uitloggen` | Elk toestel moet de code opnieuw invullen. Eén toestel afmelden kan bij Instellingen, **Toegelaten toestellen** |
| `wattf log` | Toont wat WattF meldde |
| `wattf logboek` | Vat fouten en verbroken verbindingen van de laatste week samen. Zet er een aantal dagen achter voor langer |

## Als er iets misgaat

| Wat je ziet | Wat je doet |
|---|---|
| `Could not resolve hostname wattf.local` | Wacht een paar minuten na het aanzetten. Zit je computer op hetzelfde netwerk? Zoek anders het IP-adres van de Raspberry Pi in je router en typ `ssh pi@` met dat adres erachter |
| `Permission denied` | Het wachtwoord of de gebruikersnaam klopt niet. Weet je het niet meer, maak de kaart dan opnieuw |
| `Niet gelukt:` met een reden | Los op wat er staat en plak de regel nog een keer. Dat kan geen kwaad |
| WattF antwoordt niet | Typ op de Raspberry Pi `wattf log` |

## Zonder kaartlezer

Bij een Raspberry Pi 5 kun je de kaart beschrijven terwijl hij in de Raspberry Pi zit, met een usb-c-kabel die ook gegevens doorgeeft. Dit is één keer gelukt, op een Mac met Apple-chip. Raspberry Pi belooft het op een Mac niet. Een kaartlezer is makkelijker.

1. Installeer [Homebrew](https://brew.sh) op je Mac.
2. Plak dit in Terminal. Het maakt [usbboot](https://github.com/raspberrypi/usbboot), een hulpprogramma van Raspberry Pi:

```
brew install libusb pkg-config
git clone --recurse-submodules --shallow-submodules --depth=1 https://github.com/raspberrypi/usbboot ~/usbboot
cd ~/usbboot && make
```

3. Haal alle kabels uit de Raspberry Pi. Houd de aan-uitknop ingedrukt terwijl je hem met de usb-c-kabel op je Mac aansluit.
4. Typ `sudo ./rpiboot -d mass-storage-gadget64` en wacht. In Raspberry Pi Imager staat de kaart daarna als *mmcblk0*. Ga verder met stap 1 van [Klaarzetten](#klaarzetten).
5. Is de kaart klaar, haal dan de kabel eruit en sluit de Raspberry Pi aan op zijn eigen voeding.

## Veiligheid

- WattF draait onder een eigen gebruiker en kan zijn eigen bestanden niet veranderen. Een los onderdeel plaatst de versie die jij goedkeurt.
- De geheugenkaart is niet versleuteld. Wie hem meeneemt, kan de inloggegevens lezen.
- Zet de Raspberry Pi niet open naar internet.
- Op elk toestel dat al is toegelaten, staat bij Instellingen de code voor een volgend toestel.
