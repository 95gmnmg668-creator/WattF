import { Body, GeoVector } from 'astronomy-engine';
import { bodyOf, type Happening } from '../../shared/almanac.ts';

const far = (body: Body, ms: number) => { const { x, y, z } = GeoVector(body, new Date(ms), true); return Math.hypot(x, y, z); };
const low = (name: string) => (name === 'Maan' ? 'de maan' : name), capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Why it looks the way it does, in three short sentences, and what in the drawing is not real. */
export function whyOf({ kind, about, covered, peak, shower, turn, name }: Happening): { text: string; note: string } {
  const real = 'Richtingen en afstanden zijn echt, maten zijn vergroot.', closer = 'De aarde en de maan staan in het echt veel verder uit elkaar.';
  if (kind === 'shower') return { text: `Elk jaar vliegt de aarde door het stof van ${shower!.parent}. Elk korreltje dat onze lucht raakt, licht even op. Ze lijken uit één punt te komen, zoals sneeuwvlokken in koplampen.`, note: 'De baan van het stof is berekend uit de richting en de snelheid van de vallende sterren. Het stof is veel dichter getekend.' };
  if (kind === 'lunar') return { text: covered ? 'De zon, de aarde en de maan staan op één lijn, en de maan schuift door onze schaduw. Zonlicht dat door de lucht van de aarde buigt, kleurt hem rood.' : 'De maan schuift net langs de donkere schaduw van de aarde. Hij komt alleen in de rand, waar nog een deel van het zonlicht valt.', note: closer };
  if (kind === 'solar') return { text: 'De maan schuift tussen de zon en de aarde. Alleen onder de donkere kern van zijn schaduw is de zon helemaal weg. Nederland ligt in de rand, dus hier zie je een hap.', note: closer };
  if (kind === 'full') return { text: `De zon beschijnt altijd één helft van de maan. Staat hij tegenover de zon, dan zien we die hele helft. ${name === 'Supermaan' ? 'Zijn baan is niet helemaal rond, en nu is hij vol op het punt het dichtst bij ons.' : 'Meestal schuift hij net boven of onder onze schaduw langs.'}`, note: 'Afstand, helling en vorm van de baan zijn overdreven.' };
  if (kind === 'meeting') {
    const order = [...about].sort((a, b) => far(bodyOf(a), peak) - far(bodyOf(b), peak)), near = order[0]!, back = order.at(-1)!, times = far(bodyOf(back), peak) / far(bodyOf(near), peak);
    return { text: `Ze staan niet echt bij elkaar. Vanaf de aarde kijk je in bijna dezelfde richting. ${capital(low(back))} staat ongeveer ${times.toLocaleString('nl-NL', { maximumSignificantDigits: 2 })} keer zo ver weg als ${low(near)}.`, note: about[0] === 'Maan' ? 'De maan is veel te ver weg getekend, anders zou je hem niet van de aarde kunnen onderscheiden.' : real };
  }
  if (kind === 'opposition') return { text: `De aarde draait sneller om de zon en haalt ${about[0]} in. Dan staan de zon, de aarde en ${about[0]} op één lijn. Hij is het dichtst bij en de hele nacht te zien.`, note: real };
  if (kind === 'elongation') return { text: `${about[0]} draait dichter om de zon dan wij. Daarom zie je hem nooit ver van de zon, en alleen kort na zonsondergang of voor zonsopkomst. Nu is die hoek het grootst.`, note: real };
  if (kind === 'season') return { text: `De aarde staat scheef, altijd naar dezelfde kant. ${turn === 'summer' ? 'Nu helt onze helft naar de zon toe, en draait Nederland het langst door het licht.' : turn === 'winter' ? 'Nu helt onze helft van de zon af, en draait Nederland maar kort door het licht.' : 'Nu helt geen van beide helften naar de zon, en duren dag en nacht overal bijna even lang.'}`, note: 'De scheve stand is echt, de aarde is vergroot.' };
  return { text: `De baan van de aarde is niet helemaal rond. Nu staan we het ${turn === 'near' ? 'dichtst bij de zon, midden in onze winter' : 'verst van de zon, midden in onze zomer'}. De seizoenen komen dus niet door de afstand, maar door de scheve stand van de aarde.`, note: 'Het verschil in afstand is maar 3 procent en hier sterk overdreven.' };
}
