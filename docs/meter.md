# Je eigen verbruik zien

WattF leest je HomeWizard P1-meter en laat op het scherm zien wat je nu verbruikt en wat dat kost. Dat draait op je Mac. Op je iPhone kijk je mee, op dezelfde wifi.

## Wat WattF wel en niet doet

- WattF leest alleen de P1-meter, en de vaatwasser, de boiler, je zonnepanelen, je lampen en je LG-tv's als jij die koppelt. Andere apparaten benadert het niet, en het zoekt ook niet in je netwerk.
- WattF vraagt alleen gegevens op. Het verandert niets aan de meter, start de vaatwasser alleen als jij dat aanzet en op het scherm bevestigt, en laat de boiler, verwarming en airco's met rust, tot je [bedienen](#daikin-bedienen) zelf aanzet. Koppel je je [lampen](lampen.md), dan gaat er alleen een lamp aan of uit als iemand op het scherm tikt. Een [LG-tv](#je-lg-tvs-erbij) gaat alleen uit na een tik, en alleen als je dat bij het koppelen toestaat.
- De meter en wat je via Daikin koppelt, leest WattF ook als er geen scherm openstaat. Dat staat bij Instellingen onder **Blijven lezen** en is daar uit te zetten. Dan stopt het lezen twee minuten nadat het laatste scherm dicht is. Alleen een [opname van een apparaat](herkennen.md) die jij zelf start, loopt dan nog door tot hij klaar is.
- De vaatwasser, de zonnepanelen, de lampen en de tv's leest WattF alleen zolang er ergens een scherm open is of een opname loopt.
- Je metingen blijven op je Mac, in de map `data/meter`. Alleen prijzen en weer komen van internet. Eén keer per uur, en als je Instellingen opent, vraagt WattF aan GitHub of er een nieuwere versie is. Daarbij gaat niets over je huis mee.
- Het scherm opent alleen op je Mac en op je eigen netwerk. Een ander toestel moet eerst één keer een code invullen.

## Eén keer klaarzetten

1. Installeer [Node.js](https://nodejs.org) voor macOS. Heb je macOS 13.4 of ouder, neem dan versie 22. De nieuwste vraagt macOS 13.5. Versie 22 werkte op macOS 13.0.1.
2. Download [WattF](https://github.com/95gmnmg668-creator/WattF/archive/refs/heads/main.zip) en dubbelklik op het bestand.
3. Zet in de HomeWizard-app *Lokale API* aan: **Instellingen**, **Meters**, je P1-meter. Staat hij al aan, dan hoef je niets te doen.
4. Zoek het IP-adres van de P1-meter op in je router. Bij een FRITZ!Box staat het op `fritz.box` onder **Thuisnetwerk**, **Netwerk**. De naam begint meestal met `p1meter`.
5. Open **Terminal**. Typ `cd` en een spatie, sleep de map van WattF in het venster en druk op Enter.
6. Typ `npm install` en druk op Enter.

## Starten

Typ in hetzelfde venster `npm run meter` en druk op Enter. De eerste keer vraagt WattF het IP-adres. Daarna staan er twee adressen: één voor je Mac en één voor je iPhone. Open dat laatste in Safari op je iPhone.

Je iPhone vraagt dan om een code. Die staat ook in Terminal, achter *Code voor een nieuw toestel*. Op een toestel dat al is toegelaten, staat hij bij Instellingen onder **Nieuw toestel**. Dat hoeft per toestel maar één keer, ook als je WattF later opnieuw start. Op je Mac zelf is geen code nodig als je `localhost:4780` opent.

Vraagt je Mac of Terminal je lokale netwerk mag gebruiken, of Node verbindingen mag ontvangen, kies dan **Sta toe**. Anders kan WattF de meter niet lezen of kan je iPhone het scherm niet openen.

WattF als icoon op je beginscherm zetten staat in [de stappen voor een Mac](mac.md#als-app-op-je-iphone).

## Het weer van jouw streek

WattF begint met het weer in het midden van het land. Kies bij Instellingen, **Weer van**, een stad bij jou in de buurt. Je keuze blijft in de map `data` op je Mac. Het blijft een verwachting per uur, dus de lucht buiten kan anders zijn.

## Je vaatwasser erbij

Voor een Bosch-vaatwasser die al in de Home Connect-app staat. WattF kijkt mee, en als jij dat wilt kun je hem ook starten vanaf het scherm.

1. Heb je nog geen *Client ID*, doe dan stap 1 tot en met 3 van [Bosch-vaatwasser koppelen](aansluiten.md#bosch-vaatwasser-koppelen).
2. Draait WattF nog, druk dan in Terminal op Control en C.
3. Typ `npm run meter -- vaatwasser` en druk op Enter. Vul de *Client ID* in, of druk op Enter als hij al eerder gekoppeld was.
4. WattF vraagt of je de vaatwasser ook wilt kunnen starten. Typ `ja`, of druk op Enter voor alleen meekijken.
5. Open de link die WattF toont, vul de code in en log in met het account van je Home Connect-app.

Daarna start WattF gewoon door en staat de vaatwasser bij Apparaten. De volgende keer is `npm run meter` genoeg. De gegevens van de vaatwasser komen via internet, van Bosch. WattF kijkt hooguit elke vier minuten.

**Starten vanaf het scherm**

1. Zet de vaatwasser aan, druk op *Start op afstand* en doe de deur dicht.
2. Open in WattF **Apparaten**, dan **Vaatwasser**, en tik op *Start*. WattF stelt Auto voor, en tussen 23:00 en 07:00 Eco. Met een tik kies je een ander programma. Staat er op de vaatwasser zelf iets anders, dan zie je dat erbij. Er gebeurt nog niets.
3. Tik op *Start nu*. Is er een moment dat duidelijk goedkoper is, dan kun je ook dat kiezen. De vaatwasser telt dan zelf af. Valt dat moment in de nacht en koos je zelf geen programma, dan is het met Eco.

*Extra droog* gaat altijd mee. Heeft een programma dat niet, dan zegt WattF dat en start het zonder. Andere opties die op de vaatwasser aanstaan blijven aan als het programma ze heeft. De vaatwasser vertelt alleen hoe lang zijn eigen gekozen programma duurt, bij de andere rekent WattF met een schatting.

**Vanaf een tip.** Staat op Nu dat je de vaatwasser beter later aanzet, dan plant een tik op *Ja, doe maar* de start op dat moment, Auto overdag en Eco tussen 23:00 en 07:00. Hij moet aan staan, met *Start op afstand* aan en de deur dicht. Staat er op de vaatwasser een ander programma, of zit er volgens WattF nog schone vaat in, dan vraagt WattF het eerst nog een keer. De tip verdwijnt dan. Op Nu blijft een klein regeltje staan met de starttijd. Een tik daarop opent de vaatwasser, waar je de start kunt afzeggen. Heb je zon over, dan start *Start de vaatwasser* hem meteen.

Kan hij niet starten, dan staat er wat je moet doen. WattF start hem nooit uit zichzelf, en het kan alleen op een toestel dat de code heeft gehad. Koppelde je de vaatwasser al voordat deze knop er was, dan heeft WattF alleen het recht om te kijken. Doe stap 2 tot en met 5 dan één keer opnieuw. Wil je de knop weg, doe de stappen opnieuw en druk bij stap 4 op Enter.

**Stoppen.** Op dezelfde plek kun je een programma stoppen dat loopt (*Stop programma*), of een start afzeggen die nog wacht (*Zeg start af*). WattF vraagt altijd eerst om een bevestiging. Begint de vaatwasser binnen twee minuten, dan kun je de start niet meer afzeggen. Wacht dan tot hij loopt en stop hem. Bij het stoppen pompt de vaatwasser eerst het water weg, volgens een [handleiding van een ander model](https://media3.bosch-home.com/Documents/9001641455_A.pdf) duurt dat ongeveer een minuut. De vaat is dan niet schoon en WattF meldt ook niet dat hij klaar is. Voor een nieuwe start moet je misschien opnieuw op *Start op afstand* drukken en vaatwasmiddel bijvullen. Kun je starten vanaf het scherm, dan kun je ook stoppen: het is hetzelfde recht, dus opnieuw koppelen hoeft niet.

Is de vaatwasser klaar, dan staat dat in een witte balk op het scherm Nu. Tik je op *Oké*, dan blijft er een kleine regel staan: schone vaat, nog uitruimen. Het gezicht erbij kijkt eerst blij, na 1 uur neutraal, na 2 uur boos en na 4 uur woest. De nacht, van 23:00 tot 07:00, telt niet mee. De regel verdwijnt als iemand op *Uitgeruimd* tikt of als er een nieuw programma begint. Bij Instellingen kun je invullen wie uitruimt. Die krijgt na een tik op *Uitgeruimd* een compliment. Die naam blijft in de map `data` op je Mac. Goed om te weten:

- De melding komt hooguit vier minuten na het einde. Is er dan nergens een scherm open, dan staat hij er kort nadat je WattF weer opent. Je iPhone geeft zelf geen seintje.
- WattF onthoudt wanneer het programma klaar hoort te zijn. Heeft WattF het programma niet zien draaien en staat de vaatwasser alweer uit, dan komt er geen melding.
- De deur haalt de melding niet weg, want een open deur zegt niet dat de vaat eruit is.
- Zit er schone vaat in en weet WattF dat niet, tik dan bij Apparaten, Vaatwasser op *Er zit schone vaat in*.
- Tik je op *Start* terwijl er volgens WattF nog schone vaat in zit, dan krijg je een waarschuwing. Starten kan gewoon.
- Geeft de vaatwasser geen antwoord meer, dan staat er dat hij klaar *hoort* te zijn.

Het koppelen in deze stand, de start- en stopknop en de melding zijn alleen met een nagebootste vaatwasser getest.

## Je boiler erbij

Voor een boiler aan een Daikin-warmtepomp die al in de Onecta-app staat. WattF kijkt mee: hoe warm het water is, op hoeveel graden het staat ingesteld en of de warmtepomp vanzelf of op vaste tijden opwarmt. Bij Apparaten komt ook **Verwarming** te staan, met de temperatuur in huis en de ingestelde temperatuur. Staan er airco's in je Onecta-app, dan verschijnen die ook: aan of uit, de stand, de temperatuur in de kamer en de ingestelde temperatuur. Een airco zonder verbinding staat er als *Offline*. Alles komt uit hetzelfde antwoord van Daikin, dus dat kost geen extra verzoeken. Regelt je warmtepomp op watertemperatuur in plaats van op de kamer, dan geeft Daikin de kamertemperatuur niet door. Dan staat dat er.

**Bij Daikin, één keer**

1. Ga naar [developer.cloud.daikineurope.com](https://developer.cloud.daikineurope.com) en log in met hetzelfde account en op dezelfde manier als in de Onecta-app. Met een ander account ziet WattF geen boiler.
2. Klik rechtsboven op je naam, dan op **My Apps** en **+ New App**.
3. Vul in en sla op:
   - *Application name*: `WattF`
   - *Auth strategy*: laat **Onecta OIDC** staan
   - *Redirect URI*: `https://example.com/`, precies zo, met een slash (/) aan het eind
4. Bewaar de *Client ID* en het *Client Secret* in je wachtwoordbeheer. Het Secret zie je maar één keer. Deel het met niemand, ook niet in een chat.

**In Terminal**

5. Draait WattF nog, druk dan op Control en C.
6. Typ `npm run meter -- boiler` en druk op Enter. Plak de Client ID en het Client Secret, en vul in hoeveel liter je boiler is.
7. Open de link die WattF toont, log in, zet het vinkje en klik op **I agree**.
8. Je komt op een pagina van example.com. Dat hoort zo. Kopieer het hele adres uit de adresbalk en plak het binnen een paar minuten in Terminal.

Daarna start WattF gewoon door en staan de boiler en de verwarming bij Apparaten. Heb je de boiler al eerder gekoppeld, dan hoef je dat niet opnieuw te doen. De volgende keer is `npm run meter` genoeg.

Goed om te weten:

- Daikin vraagt ook toestemming om te bedienen. Een recht om alleen te kijken is niet gevonden. WattF gebruikt het pas als je [bedienen](#daikin-bedienen) aanzet.
- WattF kijkt hooguit elk kwartier. Daikin staat 200 verzoeken per dag toe voor al je Daikin-apparaten samen. Zijn er minder dan 40 over, dan kijkt WattF nog eens per uur, zodat bedienen blijft werken.
- Gebruik deze koppeling op één computer tegelijk. Daikin geeft bij elke verlenging een nieuwe sleutel, dus twee computers loggen elkaar uit. Ga je naar een andere computer, stop WattF dan eerst op de oude.
- De sleutels staan in `data/meter`. Wil je de koppeling weg, verwijder de app dan bij *My Apps*.

Met deze stappen zijn een echte boiler, verwarming en airco's gekoppeld om mee te kijken. De stappen bij Daikin komen uit handleidingen van andere projecten ([1](https://www.npmjs.com/package/homebridge-daikin-cloud), [2](https://github.com/VarletNL/daikin-onecta-domoticz-bridge), [3](https://github.com/Cyberjamming/Domoticz-DaikinOnecta), [4](https://support.dobiss.com/books/nl-dobiss-nxt/page/daikin-integratie)), want de uitleg van Daikin zelf staat achter een pagina die niet te lezen was. Namen van knoppen kunnen dus iets anders zijn.

## Daikin bedienen

Dit staat uit. Zet het aan bij **Instellingen**, onder **Daikin bedienen**. Bij Apparaten verschijnen dan knoppen:

| Apparaat | Wat kan | Grenzen van WattF |
|---|---|---|
| Airco | Aan, uit, verwarmen, koelen of alleen ventileren, temperatuur, ventilator en luchtzuivering | 16 tot 30 °C |
| Verwarming | Temperatuur in huis, per halve graad | 16 tot 23 °C |
| Boiler | Temperatuur van het water, per graad | 50 tot 60 °C, zie [legionella](bedienen.md#grenzen-die-in-de-code-horen) |

Laat Daikin minder toe, dan gelden de grenzen van Daikin.

- Er verandert alleen iets als iemand tikt, op een toestel met de code of op de computer zelf. WattF doet het nooit vanzelf. De boiler [extra verwarmen](#de-boiler-extra-verwarmen) en [de verwarming een halve graad schuiven](#de-verwarming-een-halve-graad-schuiven) kan ook later, op een moment waar iemand ja op zei.
- WattF zet de verwarming en het warme water nooit uit. Een airco die offline is, kun je niet bedienen.
- Kiest iemand een temperatuur, dan verandert er pas iets na een tik op **Zet op**.
- WattF kijkt vlak voor elke opdracht hoe het apparaat staat, en daarna tot drie keer of het is gelukt. Dat kan anderhalve minuut duren. Zolang Daikin het niet bevestigt, blijft de oude stand staan. Lukt het niet, dan staat dat er.
- De ventilator en de luchtzuivering staan er alleen als Daikin ze voor die airco doorgeeft, en werken alleen als hij aanstaat. Bij ventileren is er geen temperatuur om in te stellen.
- Uitzetten kan altijd met een tik op het rondje, of met "Uit" als je het rondje lang indrukt. Dat hoeft niet te wachten tot Daikin de vorige opdracht heeft bevestigd.
- Een opdracht kost Daikin hooguit zes verzoeken.

Een airco is zo met een echt apparaat bediend. De rest is alleen met een nagebootste Daikin getest.

### De boiler extra verwarmen

Bij Apparaten, Boiler staat **Extra verwarmen**. Kies nu of een uur in de komende dag. 's Avonds kan WattF er ook zelf om vragen, voor de nacht erna. Dat doet het alleen als het naar schatting minstens € 0,10 scheelt. Zonder ja gebeurt er niets.

Ook de tip om de boiler later op te warmen kun je zo laten uitvoeren. Tik op *Ja, doe maar* en WattF verwarmt het water op dat uur extra. Dat houdt de boiler niet tegen: is het water eerder te koud, dan begint hij vanzelf eerder. Op Nu staat dan een klein regeltje met de tijd. Een tik daarop opent de boiler, waar je het afzegt. Heb je zon over, dan begint *Verwarm de boiler* meteen. De knoppen staan er alleen als het naar schatting geen extra geld kost.

- WattF zet de boiler dan een tijdje op 55 °C, wacht tot het water warm is en zet hem terug op wat hij was. Het gebruikt niet de stand Krachtig van Daikin, want die verwarmt met het elektrische element.
- Is het buiten kouder dan 5 °C, dan stopt WattF bij 50 °C. Daarboven kan bij kou het element gaan helpen. Die 5 graden zijn een keuze, Daikin noemt geen getal.
- Staat de boiler al op 55 °C of hoger, dan kan dit niet.
- De warmtepomp begint pas als het water ver genoeg onder de 55 °C zit. Hoe ver, stelt de installateur in. Begint hij na een uur nog niet, dan zet WattF de boiler terug en staat dat er.
- WattF moet op dat moment aanstaan en je computer moet wakker zijn. Is dat binnen een half uur weer zo, dan begint het alsnog. Anders slaat WattF het over en staat dat op het scherm.
- Verander je zelf de temperatuur, dan blijft die staan. Doe je dat vlak voor het begin, dan gaat de boiler later terug naar jouw temperatuur. WattF kijkt daarvoor vlak voor elke opdracht wat Daikin meldt. Een wijziging die nog niet bij Daikin is aangekomen, ziet het niet.
- Zet je **Daikin bedienen** uit terwijl de boiler op 55 °C staat, dan stuurt WattF niets meer, ook niet om hem terug te zetten. Dat staat dan op het scherm.
- Slaapt je computer juist tijdens het verwarmen, dan blijft de boiler op 55 °C tot hij weer wakker is. Terugzetten is dan het eerste wat WattF doet.
- De besparing is een schatting. WattF rekent met de echte tarieven, het verlies van het vat en een warmtepomp die bij kou minder zuinig is, maar met een gemiddeld gebruik van warm water.
- Het kost Daikin tot ongeveer vijftig verzoeken. Zijn er minder dan zestig over, dan begint WattF er niet aan.

### De verwarming een halve graad schuiven

Scheelt het naar schatting minstens € 0,10 om de verwarming in goedkope uren een halve graad warmer te zetten en in dure uren een halve graad koeler, dan vraagt WattF dat op Nu. Na een tik op **Ja, doe maar** doet WattF het in precies die uren. Zonder ja gebeurt er niets, en WattF vraagt het elke keer opnieuw.

- Na elke periode gaat de thermostaat terug naar wat hij was toen je ja zei. Op Nu staat dan een klein regeltje met de tijden. Een tik daarop opent de verwarming, waar je het met **Zeg af** stopt, ook als het al bezig is. De vraag komt dan gewoon terug op Nu. Alleen na **Nee** vraagt WattF het pas weer als die uren voorbij zijn.
- Draait iemand zelf aan de thermostaat, of verandert een schema in Daikin hem, dan blijft dat staan en stopt WattF ermee. WattF kijkt daarvoor vlak voor elke opdracht wat Daikin meldt, en tussendoor bij het gewone lezen. Een wijziging die nog niet bij Daikin is aangekomen, ziet het niet.
- Stond WattF uit of was er geen internet, dan begint het alsnog zolang er nog een half uur van de periode over is. Was de verwarming al verschoven, dan zet WattF hem terug zodra het weer kan. Tot die tijd blijft hij een halve graad anders staan.
- Zet je **Daikin bedienen** uit terwijl de verwarming verschoven is, dan stuurt WattF niets meer, ook niet om hem terug te zetten. Dat staat dan op het scherm.
- Het kan alleen als de gewone en de verschoven temperatuur allebei tussen 16 en 23 °C liggen, en als Daikin de kamertemperatuur doorgeeft.
- Het kost Daikin ongeveer 25 verzoeken op een dag. Zijn er minder dan dertig over, dan begint WattF er niet aan.
- De besparing is een schatting voor een gemiddeld, goed geïsoleerd huis.

Dit is alleen met een nagebootste Daikin getest.

## Je zonnepanelen erbij

Voor panelen met een omvormer van SolarEdge, als je zelf eigenaar bent van de installatie in mySolarEdge. WattF kijkt alleen mee, via internet. Een installateur of een netwerkkabel is niet nodig.

**Bij SolarEdge, één keer**

1. Log in op [developer.solaredge.com](https://developer.solaredge.com/) met je mySolarEdge-account. Vraagt SolarEdge om een profiel, kies dan *Other / Hobbyist* en *Low - personal project*. Het gratis abonnement is genoeg.
2. Klik op **Create Application** en vul in:
   - *Name*: `WattF`
   - *Service*: **Monitoring API**
   - *Access Type*: **Site Access**
   - *Scopes*: alleen **SITE_DATA**
   - *Allowed Origin URL*: `http://localhost:8765`
   - *Allowed Redirect URL*: `http://localhost:8765/callback`, met een label naar keuze
3. Bewaar de *Client ID* en het *Client Secret* in je wachtwoordbeheer. Het Secret zie je maar één keer. Deel het met niemand, ook niet in een chat.

**In Terminal**

4. Draait WattF nog, druk dan op Control en C.
5. Typ `npm run meter -- zonnepanelen` en druk op Enter. Plak de Client ID en het Client Secret.
6. Open de link die WattF toont, log in en klik op **Approve**. WattF gaat daarna vanzelf verder.
7. Zie je een pagina die niet opent, zoals bij een Raspberry Pi, kopieer dan het hele adres uit de adresbalk en plak het in Terminal.

Lukt het niet, dan staat in Terminal wat SolarEdge antwoordde, zonder je Secret of code. WattF toont ook hoeveel tekens je als Secret plakte, zodat je ziet of het compleet is.

De volgende keer is `npm run meter` genoeg. Goed om te weten:

- **Het is niet live.** SolarEdge geeft het gemiddelde van elk kwartier, als dat voorbij is. Wat je ziet is overdag meestal een kwartier tot een half uur oud. WattF telt het daarom niet op bij wat de meter nu meet. Wat je huis nu echt verbruikt, blijft overdag onbekend.
- Achteraf klopt het wel per kwartier. De [terugblik op gisteren](#gisteren) laat dan zien wat je zon scheelde.
- SolarEdge staat 2.000 verzoeken per maand toe. WattF kijkt overdag elk kwartier, op lange zomerdagen elke twintig minuten, en 's nachts niet.
- Was WattF meer dan een dag uit, dan haalt het gisteren en vandaag nog op. Wat ouder is, blijft onbekend.
- Gebruik deze koppeling op één computer tegelijk. SolarEdge geeft bij elke verlenging een nieuwe sleutel, dus twee computers loggen elkaar uit.
- De toestemming geldt hooguit 24 maanden. Staat WattF twee weken of langer uit, dan kan hij eerder verlopen. Koppel dan opnieuw.

Dit is alleen met een nagebootste SolarEdge getest. De werking komt uit projecten die het met echte panelen gebruiken ([1](https://github.com/AnthonyBe/solaredge-pvoutput-uploader), [2](https://github.com/kriskomp/ha-solaredge-v2), [3](https://github.com/EVWorth/solaredge)), want de uitleg van SolarEdge zelf was niet te openen. Namen van knoppen kunnen dus iets anders zijn.

## Je LG-tv's erbij

Voor LG-tv's met webOS. Je ziet of een tv aan is, en zet hem uit met een tik als je dat toestaat. Aanzetten kan WattF niet. Alles gaat over je eigen netwerk, dus het werkt ook als je router internet voor de tv blokkeert.

1. Zoek het IP-adres van elke tv op in je router, en geef hem daar een vast adres.
2. Draait WattF nog, druk dan in Terminal op Control en C.
3. Zet de tv aan, typ `npm run meter -- tv`, druk op Enter en vul het adres in.
4. Accepteer het verzoek op de tv. Je hebt daar een minuut voor.
5. Geef de tv een naam, en typ `ja` als je hem vanaf het scherm wilt uitzetten.
6. WattF vraagt om de volgende tv. Druk op Enter als je klaar bent.

Daarna start WattF gewoon door. De knop **Zet uit** staat bij Apparaten, bij de tv, zolang die aan is. De volgende keer is `npm run meter` genoeg.

| Wat je ziet | Wat je doet |
|---|---|
| `de tv antwoordt niet` | Kijk of de tv aanstaat en of het adres klopt. Kijk ook of je router de tv op het thuisnetwerk toelaat. Alleen internet blokkeren is geen probleem |
| `Koppel hem opnieuw` | Doe de stappen nog een keer met hetzelfde adres |
| `De tv zegt niet of hij aan is` | WattF heeft niets verstuurd. Zet hem uit met de afstandsbediening |

Koppelen en uitzetten zijn alleen met een nagebootste tv getest, nog niet met een echte.

## Wat WattF bewaart

Alles staat in `data/meter` op je Mac:

| Wat | Hoe vaak | Hoe lang |
|---|---|---|
| Stroom op de meter, per fase | Bij elke verandering van 25 watt of meer, en anders elke minuut | 35 dagen |
| Water, kamers en buiten, met de ingestelde temperatuur | Elk kwartier | 13 maanden |
| Stroomverbruik per kwartier, voor je kosten | Elk kwartier | Blijft staan |
| Hoe lang lampen en tv aan waren, en wanneer vaatwasser, was, droger, oven en Daikin stroom gebruikten | Elke minuut bijgewerkt | 35 dagen |
| Verbruik per maand van verwarming, boiler en airco's, als Daikin dat meldt, met de maanden van vorig jaar erbij | Elk kwartier bijgewerkt | Blijft staan |
| [Logboek](#logboek): fouten, verbroken verbindingen en of een opdracht lukte | Als er iets gebeurt | 90 dagen |
| Tijd en titel van je afspraken, als je je [agenda](agenda.md) koppelt | Als je iPhone ze stuurt | Tot de afspraak begint |

Daarmee is later te zien hoe snel je water afkoelt, wanneer jullie het gebruiken en wat normaal is in huis. WattF rekent dat nu nog niet uit. Wat elk apparaat deed, gebruikt WattF voor de [terugblik op gisteren](#gisteren). Uit deze metingen valt af te lezen wanneer er iemand thuis is, dus deel de map niet.

Las WattF een tijd niet, dan blijft dat een gat. Bij Instellingen staat hoeveel er vandaag gemist is.

## Logboek

WattF houdt bij wat er misgaat, zodat je fouten en patronen kunt terugvinden: wanneer een apparaat of de prijzen niet antwoordden en hoe lang, of opdrachten lukten, fouten in WattF en op het scherm, en wanneer WattF startte, stopte of je Mac sliep. Er staan geen namen, adressen, sleutels of meterstanden in.

Tik bij Instellingen, **Logboek**, op **Bekijk** voor de laatste week. Met **Kopieer voor Claude** plak je de laatste 30 dagen in een gesprek met Claude, die er verbeteringen in kan zoeken. Alleen wat jij plakt, gaat van je computer af.

In een tweede venster van Terminal kan het ook:

```
cd ~/Downloads/WattF-main
npm run logboek
```

Voor 30 dagen typ je `npm run logboek -- 30`. WattF verstuurt het logboek nooit zelf. Aan de tijden in de map `logboek` is wel te zien wanneer iemand iets bediende.

## Verwarming vergeleken met een jaar eerder

Meldt je warmtepomp zijn verbruik per maand, dan zet WattF bij Apparaten, **Verwarming**, de laatste hele maand naast dezelfde maand een jaar eerder. Een koude maand kost meer, dus het verbruik van toen is omgerekend naar het weer van nu. Dat gaat met graaddagen: hoeveel graden het buiten elke dag onder de 16 °C bleef. De buitentemperaturen van beide maanden komen van [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api).

Op Nu komt alleen een melding als het verschil duidelijk is: minstens 20% en € 5 meer, in de vorige maand. Een tik op **Oké** haalt hem weg tot de volgende maand. Onder de 10% heet het ongeveer evenveel. Het bedrag is geschat met de gemiddelde prijs van de laatste twee weken.

- **Meer verbruik is geen bewijs van een storing.** Een warmere kamer, meer thuis zijn, veel wind of minder zon tellen ook mee.
- Daikin meet niet alles. Het elektrische element schat het, volgens [gebruikers](https://community.openenergymonitor.org/t/daikin-altherma-electricity-used-and-heat-values-accuracy/27242), uit de tijd dat het aanstaat.
- Onder 50 kWh in een maand vergelijkt WattF niet, want dan zegt het verschil te weinig.

De vergelijking werkt met een echte warmtepomp van Daikin.

## Vandaag

Op het scherm Nu staat altijd wat vandaag tot nu toe kostte, en waar je aan het eind van de dag op uitkomt. Dat laatste is een schatting. Miste WattF een stuk van de dag, dan is ook het eerste bedrag deels geschat en staat er ± voor. Zonder prijzen staan de bedragen er niet.

## Gisteren

Tik op die bedragen voor een terugblik op gisteren: wat het meeste kostte, wat lang aanstond en soms een tip voor vandaag.

| Wat | Hoe WattF het weet |
|---|---|
| Het totaal | Gemeten door de P1-meter, met het tarief van elk uur |
| Lampen en tv | WattF ziet of ze aan zijn en schat het vermogen. Alleen als er een scherm openstaat. Was dat niet de hele dag zo, dan staat er *minstens* bij |
| Vaatwasser | WattF ziet dat hij draait en rekent met een gemiddeld verbruik. Ook alleen als er een scherm openstaat |
| Wasmachine, droger, oven en eigen apparaten | Herkend op de meter, nadat je een [beurt hebt opgenomen](herkennen.md) |
| Verwarming, boiler en airco | Zoals Daikin het zelf meldt, bij een warmtepomp in hele kWh per twee uur. Niet elk model doet dat. Zonder melding vallen ze onder Overig |
| Overig | Wat overblijft, zoals een pc of koelkast. Heb je zonnepanelen die WattF niet kan lezen, dan gaat de zon hiervan af |

Vanaf 6:00 staat vandaag erbij: wat je tot nu toe kwijt bent, naast gisteren tot dezelfde tijd. De bladzijde laat ook de kWh zien.

- Kan WattF je zonnepanelen niet lezen, dan telt het alleen wat er van het net komt. Wat je zelf opwekt en meteen gebruikt, ziet de meter niet.
- Wat je teruglevert gaat van het bedrag af.
- Las WattF rond middernacht of rond deze tijd gisteren niet, dan vergelijkt het niet. Je leest dan op de bladzijde waarom.

Verder:

- De terugblik is er pas als de meter en de prijzen de hele dag dekken. Per apparaat begint het bij de eerste hele dag na het bijwerken.
- Een vergelijking met een normale dag zit er nog niet in.
- Dit is met nagebootste apparaten getest. Of jouw Daikin zijn verbruik meldt, is nog niet bekend.

## Je Mac wakker houden

Slaapt je Mac, dan leest WattF niet. Zet bij Instellingen **Mac wakker houden** aan als je dat wilt voorkomen. Standaard staat het uit.

- WattF gebruikt hiervoor `caffeinate`, dat bij macOS hoort. Het stopt vanzelf als WattF stopt.
- Het werkt alleen als je Mac aan de stroom zit. Een wakkere Mac gebruikt zelf ook stroom.
- Het beeld mag uit. Doe je een MacBook dicht, dan kan hij toch gaan slapen.

Dit is nog niet op een echte Mac geprobeerd.

## Wat je ziet

| Wel | Niet |
|---|---|
| Wat je stroom nu kost, het tarief per uur en de ring | Zonder gekoppelde boiler: tips voor de boiler en het douchen. Daarvoor moet WattF de temperatuur van het water kennen |
| Wanneer er een piek komt en hoe lang die duurt | Zonder kamertemperatuur van Daikin: advies om de verwarming een halve graad warmer of koeler te zetten. WattF doet dat alleen na een ja, zie [hierboven](#de-verwarming-een-halve-graad-schuiven) |
| Of je beter kunt wachten met de was, de droger en de vaatwasser. WattF rekent met een gemiddeld verbruik | Zonder gekoppelde vaatwasser: het beste tijdstip als hij klaarstaat, en wat je bespaarde |
| De schermen Prijzen en Instellingen | Zonder [gekoppelde agenda](agenda.md): de agendabalk en de vertrektip |

## Bijwerken

Linksonder op het scherm Nu staat welke versie je hebt, met de dag en tijd waarop die is gemaakt. Staat er *er is een nieuwere*, dan kun je bijwerken. Staat er alleen de versie, dan kon WattF het nog niet nakijken.

Je metingen en het IP-adres staan in de map `data`. Die neem je mee.

1. Druk in Terminal op Control en C.
2. Geef in Finder de map **WattF-main** in Downloads de naam **WattF-oud**.
3. Download [de nieuwste WattF](https://github.com/95gmnmg668-creator/WattF/archive/refs/heads/main.zip). Staat er daarna geen map **WattF-main**, dubbelklik dan op het bestand.
4. Open **WattF-oud** en kopieer de map **data** naar **WattF-main**.
5. Typ in Terminal deze drie regels, met na elke regel Enter:

```
cd ~/Downloads/WattF-main
npm install
npm run meter
```

Vraagt WattF om het IP-adres, dan staat de map **data** niet op de goede plek. Druk op Control en C en doe stap 4 opnieuw. Gooi **WattF-oud** weg zodra je metingen er weer zijn. In die map staan ook nog je metingen en sleutels.

Staat WattF nog open op je iPhone, sluit het daar dan en open het opnieuw. Heeft je iPhone nog nooit een code ingevuld, dan vraagt WattF daar nu om.

Bij Instellingen kun je ook een **reservekopie** bewaren van je metingen en instellingen, zonder inloggegevens. Terugzetten kan op een [Raspberry Pi](raspberry-pi.md#reservekopie).

## Een toestel kwijt

Ga in WattF naar Instellingen, **Toegelaten toestellen**, en tik bij dat toestel op **Meld af**. De andere toestellen blijven gewoon werken. Voor een volgend toestel geldt daarna een nieuwe code. Een toestel dat 90 dagen niet gebruikt is, moet vanzelf opnieuw de code invullen.

Wil je ze allemaal tegelijk afmelden, stop WattF dan, gooi `access.json` weg uit de map `data/meter` en start WattF opnieuw.

## Stoppen

Druk in Terminal op Control en C, of sluit het venster. Dan wordt er niets meer gelezen. Wil je alles weg, gooi dan de map van WattF in de prullenmand.

## Overdag met zonnepanelen

De P1-meter ziet alleen wat er door de meter gaat. Leveren je panelen stroom, dan staat er daarom *Van het net* of *Naar het net* in plaats van je verbruik. Als het donker is, klopt je verbruik wel precies.
