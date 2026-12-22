// Records the real weather and prices of today and tomorrow for the preview, which cannot fetch anything itself.
// WATTF_LITRES sets the size of the boiler in the preview.
// Uses weather from a file when one is given: { "<place>": WeatherHour[] }. The result is not kept in the repository.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startWattf } from '../server/setup.ts';
import { fetchMarket } from '../server/sources/prices.ts';
import { fetchWeather } from '../server/sources/weather.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { WeatherHour } from '../shared/types.ts';
import { recorder } from './recorder.ts';

/** Large towns across the country, so nobody has to give their own. */
const PLACES: Record<string, [lat: number, lon: number]> = {
  Amsterdam: [52.37, 4.9], Arnhem: [51.98, 5.91], Eindhoven: [51.44, 5.48], Enschede: [52.22, 6.89], Groningen: [53.22, 6.57], Leeuwarden: [53.2, 5.79],
  Maastricht: [50.85, 5.69], Middelburg: [51.5, 3.61], Rotterdam: [51.92, 4.48], Utrecht: [52.09, 5.12], Zwolle: [52.51, 6.09]
};
const target = join(import.meta.dirname, 'live.json'), file = process.argv[2];
rmSync(target, { force: true });

try {
  const now = Date.now(), from = Math.floor(now / HOUR) * HOUR;
  const given = file ? JSON.parse(readFileSync(file, 'utf8')) as Record<string, WeatherHour[]> : null;
  const market = await fetchMarket(startOfDay(now, -14), startOfDay(now, 2));
  if (!market.slots.some((s) => s.end > now)) throw new Error('geen prijzen voor vandaag');
  const variants: unknown[] = [], places: Record<string, { weather: WeatherHour[]; devices: number[][] }> = {};
  for (const [name, [lat, lon]] of Object.entries(PLACES)) {
    const weather = given ? given[name] : await fetchWeather({ lat, lon });
    if (!weather?.length) throw new Error(`geen weer voor ${name}`);
    let ms = from;
    const { engine, stop } = await startWattf({ dir: join(import.meta.dirname, 'geen-data'), sources: { market: async () => market, weather: async () => weather }, clock: () => ms });
    const record = recorder(engine), devices: number[][] = [], last = weather.at(-1)!.start;
    for (; ms <= last && devices.length < 48; ms += HOUR) devices.push((await record.read()).map((n) => n + variants.length));
    variants.push(...record.variants);
    await stop();
    places[name] = { weather: weather.filter((w) => w.start > from - 24 * HOUR), devices };
  }
  writeFileSync(target, JSON.stringify({ made: now, litres: Number(process.env.WATTF_LITRES) || undefined, from, market, places, variants }));
  console.log(`Echt weer en echte prijzen vastgelegd voor ${Object.keys(places).length} plaatsen`);
} catch (e) {
  console.warn(`Voorbeeld zonder het echte weer: ${e instanceof Error ? e.message : String(e)}`);
}
