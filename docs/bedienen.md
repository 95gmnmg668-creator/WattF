# Elk apparaat bedienen via WattF

Bronnenonderzoek van 22 december 2026. Er is geen echt apparaat benaderd en geen opdracht verstuurd. WattF bedient nog niets, dit beschrijft wat ervoor nodig is. Hoe WattF opdrachten veilig afhandelt, staat in [ADR 0005](decisions/0005-control.md).

Hoe zeker iets is:

- **Fabrikant**: staat in documentatie van de fabrikant.
- **Gebruikers**: volgt uit projecten of ervaringen van anderen, de fabrikant belooft het niet.
- **Afgeleid**: onze eigen conclusie of berekening.

## Overzicht

| Apparaat | App | Beste weg voor WattF | Wat WattF kan bedienen | Belangrijkste grens |
|---|---|---|---|---|
| Daikin-warmtepomp | Onecta | Onecta-cloud, eventueel later Daikin HomeHub | Watertemperatuur hoger of lager, ruimtetemperatuur, aan en uit | 200 verzoeken per dag voor alle Daikin-apparaten samen |
| Warmwaterboiler aan de warmtepomp | Onecta | Zelfde weg | Gewenste temperatuur, gewoon of versneld opwarmen | De legionellacyclus blijft van de warmtepomp |
| Daikin-airco | Onecta | Lokaal als het wifi-deel dat kan, anders Onecta | Aan, uit, stand, temperatuur, ventilator | Veel nieuwe wifi-delen hebben geen lokale toegang |
| SolarEdge-omvormer | mySolarEdge | Eerst de functie van SolarEdge zelf | Productie begrenzen | Eén verbinding tegelijk, alleen via de netwerkkabel |
| HomeWizard P1 | HomeWizard Energy | Lokaal | Niets, meet alleen | Weet niet welk apparaat stroom gebruikt |
| Bosch-vaatwasser | Home Connect | Officiële Home Connect-API | Programma kiezen, starten, starttijd verschuiven | Start op afstand moet op de machine aanstaan |
| Miele-wasmachine en -droger, niet slim | Geen | Advies op het scherm | Niets | Een schakelstekker is geen oplossing |
| Philips Hue | Hue | Lokaal | Aan, uit, dimmen, scènes | Meet geen verbruik |
| Hue Sync Box | Hue Sync | Lokaal | Synchroniseren aan of uit, energiestand | Weinig te besparen |
| LG-tv (2020 en 2021) | LG ThinQ | Lokaal | Uit, beeld uit, energiestand, aan | Aanzetten vraagt een stand die zelf stroom kost |
| Apple TV | Woning, Afstandsbediening | Home Assistant | Slaapstand en wekken | Breekt soms na een update van Apple |
| PlayStation 5 | PS App | Lokaal, eenmalig koppelen | Ruststand en wekken | Nooit de stroom eraf |
| Gamingcomputer | Geen | Klein hulpprogramma op de pc | Slaapstand en wekken | Nooit de stroom eraf |
| Laptops | Geen | Niet koppelen | Niets | Verbruik is te klein |
| Philips-airfryer zonder wifi | HomeID, alleen recepten | Advies op het scherm | Niets | Niet op afstand inschakelen |
| Oude tv zonder updates | Geen | Buiten het netwerk houden | Niets | Beveiliging |
| FRITZ!Box | FRITZ!App | Lokaal, alleen lezen | Niets nodig | Kan wel helpen zien of er iemand thuis is |

## Wat het onderzoek verandert

1. **De airco kan waarschijnlijk niet lokaal.** Meerdere eigenaren van het wifi-deel BRP069C4x zien alle bekende lokale adressen weigeren. Onecta is dan de enige weg zonder extra hardware.
2. **Alle Daikin-apparaten delen één dagbudget.** Warmtepomp, boiler en airco's mogen samen 200 verzoeken per dag doen. WattF moet daar zuinig mee plannen.
3. **SolarEdge heeft zelf al een stand voor negatieve prijzen.** Die hoeft WattF niet na te bouwen. Wel schakelt hij volgens een gids de panelen helemaal uit, ook voor eigen gebruik.
4. **De vaatwasser kan nu al op het goedkoopste uur starten**, met de HomeWizard-app en Home Connect. Handig om te proberen, en een voorbeeld om beter te doen.
5. **Miele verbiedt in een handleiding van een warmtepompdroger een schakelbaar stopcontact.** Een meetstekker met schakelaar valt daar mogelijk ook onder.
6. **Wekbaar houden kost stroom.** Een tv, console of pc op afstand aan kunnen zetten is alleen gemak. Uitzetten is wat bespaart.
7. **Salderen stopt op 1 januari 2027.** Eigen zonnestroom direct gebruiken wordt daarna veel meer waard, dus boiler, vaatwasser en airco op zon worden belangrijker.

## Daikin-warmtepomp en boiler

**App:** Onecta. Aanmelden met een Daikin-account.

### Wegen

| Weg | Lezen | Bedienen | Nodig | Zekerheid |
|---|---|---|---|---|
| **Onecta-cloud** | Temperaturen, standen, verbruik met ongeveer een uur vertraging | Watertemperatuur, aan en uit, versneld opwarmen, verschuiving van de verwarmingswatertemperatuur of ruimtetemperatuur | Ontwikkelaccount bij Daikin, geen hardware | Gebruikers, veel gebruikt |
| **Daikin HomeHub (EKRHH)** | Temperaturen, storingen, status | Watertemperatuur 30 tot 60 °C, slimme stand 0 tot 3, vermogensgrens tot 20 kW | Kastje van ruim € 300 tot € 600, installateur, geschikte firmware | Fabrikant |
| **Slimme contacten (SG Ready)** | Niets | Vier standen: normaal, uit, aanbevolen aan, gedwongen aan | Twee relais en een instelling door de installateur | Fabrikant |
| **ESPAltherma** | Heel veel interne waarden | Alleen aan/uit-relais en slimme contacten | Zelfbouw op een interne aansluiting | Gebruikers |
| **P1P2MQTT** | Heel veel | Ook watertemperatuur | Zelfbouwprint op de thermostaatbus, model van belang | Gebruikers, op eigen risico |
| **Oude LAN-adapter (BRP069A61 of A62)** | Temperaturen | Afhankelijk van versie | Alleen als hij er al zit | Nog uitzoeken |

**Keuze:** begin met Onecta. Dat kost niets extra en doet alles wat de boiler nodig heeft. Koop de HomeHub pas als blijkt dat het dagbudget of de cloud echt in de weg zit.

### Wat WattF moet bouwen

- Rechtstreeks koppelen met de Onecta-cloud, zodat Home Assistant niet nodig is. [daikin-controller-cloud](https://github.com/Apollon77/daikin-controller-cloud) (MIT, Node) past bij WattF.
- Eén lezing van alle Daikin-apparaten tegelijk, elke 10 minuten overdag en elke 30 minuten 's nachts. Dat zijn ongeveer 110 van de 200 verzoeken per dag *(afgeleid: 15 uur × 6 + 9 uur × 2 = 108)*.
- Altijd een reserve voor opdrachten van mensen. Bij een blokkade wachten, want doorvragen verlengt hem.
- Na een opdracht een tot twee minuten wachten met controleren.

### Wat jij moet doen

1. Een account maken op `developer.cloud.daikineurope.com`, met dezelfde aanmelding als in de Onecta-app.
2. Daar een app registreren en twee sleutels aan WattF geven. Het terugkeeradres moet met `https` beginnen en mag niet `localhost` zijn.
3. Op het typeplaatje de modelnaam van binnen- en buitenunit opzoeken. Daarmee is duidelijk welke andere wegen openstaan.

### Grenzen die in de code horen

- **Legionella:** de wekelijkse cyclus loopt bij Daikin door, ook als het warme water uitstaat. Schakelt iemand het water uit tijdens die cyclus, dan volgt storing AH. WattF schakelt het warme water daarom niet uit, maar verlaagt alleen de gewenste temperatuur, en doet niets tijdens de cyclus.
- **Ondergrens:** Milieu Centraal noemt 50 tot 55 °C voor dagelijks gebruik en wekelijks boven 60 °C. Een vergelijkbaar project gebruikt 50 °C normaal, 45 °C verlaagd en 43 °C als bodem. Lager dan dat is geen goed idee zonder dat de cyclus aantoonbaar werkt.
- **Versneld opwarmen is de dure stand.** Volgens de handleiding helpt het elektrische element dan mee. Voor "even goedkoop bijwarmen" dus gewoon de temperatuur hoger zetten, niet versneld opwarmen.
- **Boven ongeveer 53 tot 55 °C** kan het element ook meehelpen, afhankelijk van model en instelling. Warmte opslaan boven die grens levert daardoor minder op.
- Verwarming bijsturen via een kleine verschuiving van de watertemperatuur, niet via aan en uit. Vaak schakelen is slecht voor de compressor: de makers van de cloudkoppeling raden minstens tien minuten ertussen aan.

### Wat anderen al maakten

- [heat-pump-forecast-optimizer](https://github.com/Maverick3008/home-assistant-heat-pump-forecast-optimizer) (MIT): verschuift warm water naar het warmste deel van de dag, omdat een warmtepomp dan zuiniger is. Bewaakt een bodem van 43 °C en de legionellacyclus. Lijkt het meest op wat WattF wil.
- [Smart grid for Daikin](https://daikin.erikeng.se/en-nl/): webdienst die via Onecta verwarming en warm water naar goedkope uren schuift, ook in Nederland. Rekent zonder belasting en netkosten.
- [daikin_onecta](https://github.com/jwillemsen/daikin_onecta) (GPL-3.0): de meest gebruikte koppeling met Home Assistant.
- [ha-daikin-home-hub](https://github.com/julioromano/ha-daikin-home-hub) (MIT): voor de HomeHub. De maker meldt dat er nog niets op echte hardware is bevestigd.
- Ervaring met de HomeHub in evcc: "aanbevolen aan" warmt de boiler niet altijd, en werkt volgens gebruikers niet als de pomp al verwarmt.

**Nog onzeker:** welk model het is, welke temperaturen Onecta voor deze boiler toestaat, en of de installateur de boiler op "alleen nawarmen" of op een schema zette. In een schema werken eigen temperaturen anders.

## Daikin-airco

**App:** Onecta. Oudere modellen gebruikten Daikin Online Controller.

Welke weg kan, hangt af van het wifi-deel:

| Wifi-deel | Lokaal | Bron |
|---|---|---|
| BRP069A en BRP069B | Ja, de oude lokale verbinding | Gebruikers |
| BRP069C4x met firmware 1.x | Bij één gedocumenteerd exemplaar wel | Gebruikers |
| BRP069C4x met firmware 2.0 tot en met 2.6 | Nee, elk bekend adres geeft "niet gevonden" | Meerdere gebruikers, tot oktober 2026 |
| Firmware 2.8 en hoger | Ja, de nieuwe lokale verbinding, bij bepaalde modellen | Gebruikers. Niemand in de gevonden meldingen kreeg 2.8 op een C4x |

**Keuze:** lokaal als het lukt, anders Onecta. Dan telt de airco mee in het gedeelde dagbudget. Voor een airco is elke tien minuten lezen genoeg.

**Extra mogelijkheid:** [Faikout](https://codeberg.org/RevK/ESP32-Faikout) (GPL) is een klein los printje in de binnenunit dat de airco volledig lokaal bedient. Veel Perfera-modellen staan als werkend op de lijst. De unit moet er wel voor open, er zit gevaarlijke spanning in en dit kan gevolgen hebben voor de garantie *(afgeleid)*. Alleen overwegen als Onecta tegenvalt.

**Bedienen:** aan, uit, verwarmen, koelen, drogen, temperatuur, ventilator, zuinige stand. Bij de oude lokale verbinding moet elke opdracht alle waarden bevatten, dus altijd eerst lezen. Anders verandert WattF ongemerkt de ventilatorstand.

**Grenzen:** minstens tien minuten tussen aan en uit, en nooit tegelijk koelen en verwarmen met de warmtepomp.

**Wat jij moet doen:** in Onecta bij de airco het type wifi-deel en de firmware opzoeken. Zelf niet updaten in de hoop op lokale toegang: in mei 2026 meldden gebruikers dat units na een update onbereikbaar werden.

## SolarEdge-omvormer

**App:** mySolarEdge. De installateur gebruikt SetApp of SolarEdge Go.

### Wegen

| Weg | Wat het doet | Zekerheid |
|---|---|---|
| **Negatieve tariefoptimalisatie in mySolarEdge** | Stopt vanzelf bij negatieve prijzen. Belasting, opslag en btw vul je zelf in | Fabrikant biedt het aan. Een gids meldt dat de panelen dan helemaal uitgaan, dus ook niet voor eigen verbruik |
| **Exportgrens** | Beperkt alleen wat het net op gaat, tot 0 W. Het huis blijft op zon draaien | Fabrikant. Vereist een extra meter die op de omvormer is aangesloten. De P1-meter telt daarvoor niet *(afgeleid)* |
| **Tijdelijke grens via Modbus** | WattF stuurt een percentage dat vanzelf vervalt als WattF stopt | Fabrikant, getest door gebruikers. Of het op dit exemplaar werkt is onbekend |
| **Vaste grens via Modbus** | Blijft staan tot iemand hem terugzet | Staat in geheugen dat slijt, dus niet vaak schrijven |

**Keuze:** zet eerst de stand van SolarEdge zelf aan. Wil je bij negatieve prijzen wel je eigen zonnestroom gebruiken, dan is de tijdelijke grens de juiste bouwsteen: WattF leest met de P1 wat het huis vraagt en laat de omvormer precies dat leveren.

### Technisch, voor later

- Dynamische grens: register `0xF322` (0 tot 100%), na inschakelen met `0xF300`. `0xF310` bepaalt na hoeveel seconden zonder opdracht de terugvalstand geldt, `0xF312` welke stand dat is. Zet die op 100%, dan komt de volle productie vanzelf terug als WattF uitvalt.
- Vooraf eenmalig: geavanceerde regeling aan (`0xF142`) en vastleggen (`0xF100`). Dat verandert installateursinstellingen, dus alleen met toestemming en liefst samen met de installateur.
- De dynamische waarde wordt niet bewaard. Home Assistant waarschuwt dat andere instellingen in flashgeheugen staan en niet elke paar minuten geschreven mogen worden.
- Rechtstreeks verbinden kan maar één programma tegelijk. SolarEdge ondersteunt dit alleen via de netwerkkabel, niet via wifi. Sommige gidsen beweren het tegendeel.
- 's Nachts kan de verbinding weg zijn. Dat is geen storing.

**Voorbeelden:** [ha-solaredge-modbus-control](https://github.com/cnapagoda/ha-solaredge-modbus-control) (MIT) doet precies de tijdelijke grens met terugval na 120 seconden, maar is volgens de maker alleen met een nagebootste omvormer getest. [solaredge-modbus-multi](https://github.com/WillCodeForCats/solaredge-modbus-multi) is ouder en breder gebruikt.

**Grenzen:** een exportgrens kan onderdeel zijn van een afspraak met de netbeheerder. WattF verandert die nooit.

**Loont het?** Alleen bij echt negatieve prijzen, en alleen als terugleveren dan geld kost. Tot en met 31 december 2026 vangt salderen dat meestal op. Vanaf 1 januari 2027 niet meer. ANWB Energie schrijft dat je dan de prijs van dat uur krijgt en dat die negatief kan zijn.

## HomeWizard P1-meter

**App:** HomeWizard Energy. Bedient niets, maar is de basis onder alles: zonder deze meter weet WattF niet of er zon over is.

- Versie 2 van de lokale verbinding is versleuteld, vraagt een sleutel (knop op de meter indrukken, binnen 30 seconden) en kan metingen vanzelf doorsturen.
- Ook voor de meetstekker is versie 2 er, nog als proef. HomeWizard ontwikkelt versie 1 volgens de makers van [homewizard-energy-api](https://github.com/jvandenaardweg/homewizard-energy-api) niet meer door en wil hem verwijderen.
- WattF kan met één meting per seconde controleren of een opdracht effect had: gaat de vaatwasser aan, dan moet het verbruik stijgen.

**Bestaat al:** de HomeWizard-app kan Home Connect-apparaten starten op zon of op het goedkoopste uur. Zon en prijs combineren kan daar volgens de Consumentenbond niet. Dat is precies waar WattF iets toevoegt.

## Bosch-vaatwasser

**App:** Home Connect.

### Wegen

| Weg | Voor | Tegen |
|---|---|---|
| **Officiële Home Connect-API** | Ondersteund, werkt met een gewoon account, starttijd achteraf verschuiven kan | Via internet, 1000 verzoeken per dag |
| **Lokaal via onofficiële projecten** | Geen internet nodig na het koppelen | Niet door Bosch ondersteund. Uitgesteld starten geeft nog fouten bij sommige apparaten |
| **Matter** | Zou lokaal en officieel zijn | Home Connect begint met koelkasten en noemt geen vaatwassers. De meeste bestaande apparaten krijgen het niet |

**Keuze:** de officiële API. De lokale projecten ([homeconnect_local_hass](https://github.com/chris-mc1/homeconnect_local_hass), [openHAB Home Connect Direct](https://www.openhab.org/addons/bindings/homeconnectdirect/)) zijn een goede tweede stap als je helemaal zonder cloud wilt.

### Zo werkt het

1. Je ruimt in, sluit de deur en drukt op *Start op afstand*.
2. WattF vraagt hoe laat hij klaar moet zijn en toont: nu, straks, vannacht, met bedragen.
3. WattF start het programma met een uitstel in seconden (`StartInRelative`, tot bijna 24 uur). De machine telt zelf af, dus het gaat door als WattF of internet uitvalt.
4. Verandert het plan, dan schuift WattF de starttijd op zolang het programma niet loopt. Een ontwikkelaar heeft dat op een Neff-machine laten werken.

### Grenzen

- *Start op afstand* heeft twee standen. Bij **handmatig** druk je elke keer op de knop, en gaat hij uit zodra de deur opengaat. Bij **permanent** staat hij altijd aan. Handmatig is beter: het indrukken betekent "hij is vol en mag". Bij permanent kan een automatisme een lege of halfvolle machine starten.
- Vijf starts per minuut, vijftig verzoeken per minuut. Tien fouten achter elkaar blokkeren tien minuten. WattF probeert dus nooit blind opnieuw.
- WattF heeft nu alleen leesrechten. Voor starten is het extra recht `Dishwasher-Control` nodig en moet je opnieuw inloggen.
- Bosch raadt uitstel af bij vloeibaar afwasmiddel, omdat het kan weglekken.
- Stand luisteren kan met een open verbinding. Berichten daarover tellen niet mee voor het dagbudget. Dat is beter dan elke vier minuten vragen, zoals WattF nu doet.

**Wat een beurt gebruikt:** bij een vergelijkbaar model geeft Bosch 0,54 kWh voor Eco 50° (4:55 uur), 0,68 tot 1,30 voor Auto, 0,80 voor Stil en 1,05 voor Express 60°. Bij € 0,30 prijsverschil scheelt wachten met Eco dus ongeveer € 0,16 *(afgeleid)*. Van Express naar Eco gaan scheelt op elk uur ongeveer de helft.

## Miele-wasmachine en -droger, niet slim

**App:** geen. Miele@home werkt alleen op modellen met wifi of een insteekmodule.

- **Op afstand starten kan niet.** Er is geen verbinding en het indrukken van de startknop blijft nodig.
- **Een schakelstekker is geen oplossing.** In twee handleidingen van Miele-warmtepompdrogers ([1](https://media.miele.com/downloads/d7/04/01_C7F13838F8D91FE095B5802E4F48D704.pdf), [2](https://media.miele.com/downloads/94/6a/00_C7F138388DEE1FD0A2947105B7F7946A.pdf)) staat dat hij niet op een schakelbaar stopcontact mag, zoals een tijdschakelaar of piekbeveiliging. De tweede noemt brandgevaar als reden. Ook waarschuwt Miele voor zelfontbranding als een programma stopt vóór het afkoelen. Kijk dit na in de handleiding van je eigen model.
- **Meten** kan het veiligst zonder schakelaar ertussen: met een vaste meter in de meterkast, of door het verloop op de P1-meter te herkennen. Een meetstekker met de schakelaar vergrendeld op "aan" is een grijs gebied. De HomeWizard-stekker mag 3.680 W kort en 2.760 W langdurig aan.
- **Wat wel goed werkt:** Miele-modellen hebben vaak zelf een startuitstel, bij een bekeken wasmachine tot 24 uur. WattF zegt dan: "Zet het uitstel op 5 uur, dat scheelt € 0,22." Jij drukt, de machine doet de rest. Zonder extra hardware en volgens de handleiding.
- [ha_washdata](https://github.com/3dg1luk43/ha_washdata) (AGPL-3.0) leert programma's herkennen aan het stroomverloop en schat de resterende tijd. Door de licentie kan WattF die code niet zomaar overnemen, het idee wel.

**Droger 's nachts:** een Vlaamse brandweerzone raadt af om wasmachine, droger en vaatwasser 's nachts zonder toezicht te laten draaien. WattF hoort de droger daarom standaard niet voor de nacht aan te raden, ook niet als dat het goedkoopst is.

## Philips Hue

**App:** Hue. Volledig lokaal via de bridge, met dezelfde sleutel als voor het uitlezen.

- Aan, uit, dimmen, kleur en scènes, per lamp of per kamer.
- Philips raadt aan: hooguit tien opdrachten per seconde naar lampen en één per seconde naar groepen. Schakel een kamer dus als groep.
- De bridge stuurt veranderingen vanzelf door, zodat WattF meteen ziet dat iemand zelf op de schakelaar drukte. Dan wint die persoon.
- Hue-lampen en Hue-stekkers melden geen verbruik. WattF schat het uit type en helderheid.
- Een Hue-stekker kan elk eenvoudig apparaat schakelen, zoals een sfeerlamp. Niet gebruiken voor zware apparaten.

**Loont het?** Weinig in euro's. Een led-lamp van 9 W die tien uur onnodig brandt kost bij € 0,30 per kWh bijna 3 cent *(afgeleid)*. Het is vooral geschikt voor bewustwording en de grap over lampen die altijd aanstaan.

## Hue Play HDMI Sync Box

**App:** Hue Sync. Lokaal, na eenmalig de knop ingedrukt houden tot het lampje groen is.

- Bedienen: synchroniseren aan of uit, video, muziek of spel, helderheid, HDMI-ingang en energiestand.
- Nuttig als gevolg van iets anders: tv uit, dan Sync Box naar de energiestand en de tv-lampen uit.

## LG-tv's

**App:** LG ThinQ. Voor WattF is die niet nodig, de tv praat zelf op het thuisnetwerk.

- **Uitzetten, beeld uit met geluid aan, energiestand en helderheid** kunnen lokaal na één keer toestemming geven op de tv. Beeld uit is de slimste besparing bij radio of muziek.
- **Aanzetten** gaat met een wekbericht. Dat werkt alleen als *Inschakelen via wifi* aanstaat, en vaak ook *Quick Start+*. Die laatste houdt de tv half wakker en verbruikt daardoor meer in stand-by. Niet aanzetten alleen voor WattF.
- **Koppelproblemen in 2026:** op webOS 26 weigerden tv's de oude manier van koppelen, met de melding dat het certificaat geblokkeerd is. Home Assistant loste dat in augustus grotendeels op. De gevonden lijsten met updates beginnen bij modellen uit 2022, dus tv's uit 2020 en 2021 lijken niet geraakt. Dat LG die zeker overslaat, is niet bevestigd.
- WattF gebruikt `lgtv2` 2.1.1. Die probeert bij deze melding vanzelf een aanmelding zonder certificaat. Dat staat in de broncode, het is niet op een tv getest.

## Apple TV

**App:** geen aparte app, wel Woning en de afstandsbediening op de iPhone.

- Apple biedt geen openbare verbinding. [pyatv](https://pyatv.dev) heeft het protocol nagemaakt en zit in Home Assistant. Koppelen gaat met een code op de tv.
- Wekken en slaapstand werkten na tvOS 26 een tijd niet. Dat is opgelost in pyatv 0.18, dat sinds Home Assistant 2026.7 meekomt.
- "Uit" is niet altijd uit: speelt de Apple TV muziek op HomePods, dan meldt hij zich als uit. Gebruik deze stand dus niet als bewijs dat er niemand is.
- Er is een Node-versie, [node-appletv-remote](https://github.com/energee/node-appletv-remote) (MIT), maar die is heel jong.

**Keuze:** via Home Assistant, of helemaal niet. Een Apple TV is zuinig en gaat vanzelf slapen. Hij hoort in WattF als signaal, niet als besparing.

## PlayStation 5

**App:** PS App.

- **Status** is lokaal te lezen zonder koppeling.
- **Ruststand en wekken** kan lokaal na één keer koppelen: op de PS5 bij *Remote Play* een code opvragen. Daarnaast is een PlayStation-account-ID nodig.
- Wekken werkt alleen vanuit ruststand, en alleen als *Met internet verbonden blijven* en *Inschakelen via netwerk* aanstaan.
- Voorbeelden: [playactor](https://github.com/dhleong/playactor) (ISC, Node, past bij WattF) en [playstation-5](https://github.com/SH1FT-W/playstation-5) voor Home Assistant (GPL-3.0).

**Loont het?** Sony meet ongeveer 200 tot 217 W tijdens spelen, 42 tot 47 W in het hoofdmenu, 3 tot 5 W in ruststand met alles aan en 0,5 W in de zuinige stand. Een vergeten PS5 in het menu kost per nacht van acht uur ongeveer 0,36 kWh. Maar Sony zet hem standaard zelf na 20 minuten uit.

**Grenzen:** nooit uitzetten tijdens een spel, download of update. Lokaal is niet te zien wat er draait, dus altijd eerst vragen op het scherm. Nooit de stroom eraf halen.

## Gamingcomputer en laptops

- **Slaapstand:** er moet iets op de pc draaien dat de opdracht uitvoert. [HASS.Agent](https://hass-agent.com/) bestaat voor Windows met Home Assistant. Voor WattF alleen volstaat een klein eigen programma dat één ding mag: slapen.
- **Wekken:** Wake-on-LAN, mits aangezet in de pc en liefst met netwerkkabel.
- **Simpelste besparing:** Windows zelf na een kwartier laten slapen. Daar is geen koppeling voor nodig.
- **Laptops** horen er niet in. WattF kan hooguit zeggen dat dit een goed moment is om op te laden.
- Nooit via een stekker uitschakelen: dat kan bestanden beschadigen.

## Philips-airfryer

De modellen zonder wifi, zoals de Premium XXL met Smart Sensing, noemen wel een app (HomeID), maar die geeft recepten. Het gegevensblad noemt geen verbinding.

- WattF kan hem niet bedienen, en hoort dat ook niet te doen: 2.225 W hitte zonder iemand erbij.
- Wel nuttig als advies. Twintig minuten vol vermogen is hooguit 0,74 kWh, dus op een piekuur van € 1,00 ongeveer € 0,74 en op een gewoon uur van € 0,25 ongeveer € 0,19 *(afgeleid)*. Bij zulke pieken is het verschil echt voelbaar.

## Oude tv zonder updates

Blijft van het netwerk. Een gewone stekker met knop of een schakelstekker is hier prima: weinig vermogen en er kan niets stuk. Alleen als hij merkbaar stand-byverbruik heeft.

## FRITZ!Box

Geen apparaat om te bedienen, wel handig:

- Hij kan melden welke telefoons thuis zijn. Daarmee weet WattF of er iemand is, zonder extra sensoren. Dit is gevoelige informatie en hoort alleen aan te staan als alle bewoners dat goedvinden.
- FRITZ!-stekkers kunnen schakelen en meten via de FRITZ!Box, als die er ooit komen.
- WattF verandert nooit iets aan de router.

## Dit bestaat al als geheel

| Project | Wat het doet | Wat WattF ervan leert |
|---|---|---|
| [HomeWizard Energy](https://www.homewizard.com/home-connect/) | Start Bosch-apparaten op zon of prijs | Een tijdvenster en een programma is genoeg uitleg voor de gebruiker |
| [DAO, day-ahead](https://github.com/corneel27/day-ahead) | Nederlands. Rekent per uur het beste plan uit voor boiler, warmtepomp, machines en batterij, via Home Assistant | Rekenen en schakelen gescheiden houden. Krachtig, maar veel instellen |
| [EMHASS](https://github.com/davidusb-geek/emhass) (MIT) | Rekent een dagplan uit met zonverwachting | Idem |
| [evcc](https://github.com/evcc-io/evcc) | Vooral laadpalen, ook warmtepompen en slimme schakelaars. Een deel vraagt een sponsorbijdrage | Een klein scherm met één duidelijke stand per apparaat |
| [Power by the Hour](https://community.homey.app/t/app-pro-power-by-the-hour-your-free-energy-management-system-on-homey-it-measures-predicts-plans-and-controls/20535) | Voor Homey. Meet, voorspelt en plant apparaten | Leert de zonopbrengst zelf, zonder gegevens over het dak |
| [Tibber](https://tibber.com/nl/warmteregeling) | Stuurt verwarming op prijs. Daikin staat er niet tussen | Comfort als belofte: nooit meer dan een paar graden afwijken |

Geen van deze projecten combineert precies wat WattF wil: één muurscherm, bedragen in euro's en de vraag of wachten het ongemak waard is. Dat is een indruk uit deze lijst, geen bewijs dat het nergens bestaat.

## Voorgestelde volgorde

1. **Vaatwasser uitgesteld starten.** Officieel ondersteund, veilig en meteen zichtbaar in euro's.
2. **Lampen en Sync Box.** Lokaal en onschuldig, goed om bevestiging en handmatig ingrijpen mee te testen.
3. **Boiler** tussen een vaste onder- en bovengrens, via Onecta. Waarschijnlijk de grootste besparing die automatisch kan.
4. **Airco** via dezelfde Onecta-koppeling.
5. **Tv, PS5 en pc** alleen uitzetten, na een vraag op het scherm.
6. **Verwarming** met kleine verschuivingen, pas na een paar weken meten.
7. **Omvormer** als laatste, en alleen als de eigen functie van SolarEdge niet voldoet.

## Nog te doen

Dit is een tussenversie. Volgorde voor de volgende ronde:

1. **SolarEdge:** [Firmware 4.25.15 bug or solaredge is closing modbus?](https://github.com/WillCodeForCats/solaredge-modbus-multi/discussions/1200) lezen. De titel past bij een omvormer die de verbinding meteen verbreekt. Ook de firmwarenotities van SolarEdge en [discussie 683](https://github.com/WillCodeForCats/solaredge-modbus-multi/discussions/683) over vermogensgrenzen.
2. **SolarEdge-cloud:** nagaan of de oude versie van de cloudverbinding echt is gestopt en wat ervoor in de plaats kwam.
3. **Onecta:** geldt het dagbudget per app of per account? Bronnen spreken elkaar tegen.
4. **Oude Daikin LAN-adapter:** wat kan [daikin_altherma](https://github.com/tadasdanielius/daikin_altherma) lokaal bedienen?
5. **Miele-wasmachine:** staat het verbod op een schakelbaar stopcontact ook in die handleidingen?
6. **HomeWizard en Home Connect:** kost sturen op prijs een abonnement? De Consumentenbond zegt van wel, HomeWizard zelf noemt de taken gratis.
7. **Planners:** [smartstart](https://github.com/alexw23/smartstart), [home-energy-manager](https://github.com/albinati/home-energy-manager) en [watt-window](https://github.com/olig89/watt-window) lezen.
8. Bronlinks per bewering toevoegen en `docs/devices.md` en de teksten in de app gelijktrekken.
