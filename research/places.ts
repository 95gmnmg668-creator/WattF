// Fetches every town of the Netherlands with its middle, and writes shared/towns.json. Run it again when towns change:
//   node research/places.ts
// Source: Basisregistratie Adressen en Gebouwen (BAG), by way of the PDOK Locatieserver.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { nameTowns, type Town } from '../shared/places.ts';

const ROWS = 100;
const schema = z.object({ response: z.object({ numFound: z.number(), docs: z.array(z.object({ woonplaatsnaam: z.string(), gemeentenaam: z.string(), provincienaam: z.string(), centroide_ll: z.string() })) }) });

const towns: Town[] = [];
for (let start = 0, total = 1; start < total; start += ROWS) {
  const query = new URLSearchParams({ q: '*:*', fq: 'type:woonplaats', fl: 'woonplaatsnaam,gemeentenaam,provincienaam,centroide_ll', sort: 'identificatie asc', rows: String(ROWS), start: String(start) });
  const answer = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?${query}`);
  if (!answer.ok) throw new Error(`PDOK: ${answer.status}`);
  const { response } = schema.parse(await answer.json());
  total = response.numFound;
  for (const d of response.docs) {
    const [lon, lat] = d.centroide_ll.match(/-?\d+(\.\d+)?/g)!.map(Number);
    towns.push({ name: d.woonplaatsnaam, municipality: d.gemeentenaam, province: d.provincienaam, lat: Number(lat!.toFixed(2)), lon: Number(lon!.toFixed(2)) });
  }
}
const named = nameTowns(towns);
writeFileSync(join(import.meta.dirname, '../shared/towns.json'), `{\n${Object.entries(named).map(([name, spot]) => `  ${JSON.stringify(name)}: ${JSON.stringify(spot)}`).join(',\n')}\n}\n`);
console.log(`${Object.keys(named).length} plaatsen van ${towns.length}`);
