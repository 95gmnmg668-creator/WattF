// How small an appliance may be to measure it on the meter, tested in invented houses with real appliances from tracebase.
//   node research/measure.ts <folder of tracebase> [tries per size]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Measuring } from '../shared/measure.ts';

const [root, tries = '400'] = process.argv.slice(2);
if (!root) throw new Error('geef de map van tracebase');
const COUNT = 17_280, STEP = 5000;
// the same houses every time
let seed = 11;
const random = () => { seed = (seed * 1_664_525 + 1_013_904_223) >>> 0; return seed / 2 ** 32; };

const loaded = new Map<string, Float32Array>();
/** One day of one appliance, a value every 5 seconds. */
function day(kind: string): Float32Array {
  const list = readdirSync(join(root!, 'complete', kind)).filter((f) => f.endsWith('.csv')).sort().slice(0, 30), file = list[Math.floor(random() * list.length)]!;
  const known = loaded.get(kind + file);
  if (known) return known;
  const out = new Float32Array(COUNT).fill(-1);
  for (const line of readFileSync(join(root!, 'complete', kind, file), 'latin1').split('\n')) {
    const m = / (\d+):(\d+):(\d+);(\d+)/.exec(line);
    if (m) out[Math.floor((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) / 5)] = Number(m[4]);
  }
  for (let i = 0, last = 0; i < COUNT; i++) { if (out[i]! < 0) out[i] = last; else last = out[i]!; }
  loaded.set(kind + file, out);
  return out;
}

for (const phases of [3, 1]) for (const size of [10, 20, 30, 50, 90, 150, 250, 1000, 2000]) {
  let right = 0, wrong = 0, waited = 0;
  for (let n = 0; n < Number(tries); n++) {
    const start = Math.floor(COUNT * (0.3 + random() * 0.6)), others = ['Refrigerator', 'Freezer', 'TV-LCD', 'PC-Desktop', 'Router', 'Lamp'].filter((k) => k === 'Refrigerator' || random() < 0.5).map((kind) => ({ kind: day(kind), phase: Math.floor(random() * 3) % phases }));
    const pump = Math.floor(random() * 3) % phases, own = Math.floor(random() * 3) % phases, watts = size * (0.9 + random() * 0.2), begin = 30 + random() * 40, m = new Measuring();
    let heat = random() < 0.3 ? 15 : 500 + random() * 1200, off = Infinity, done = false;
    const drift = (random() - 0.5) * 10;
    for (let i = 0; i < 24 * 6 && !done; i++) {
      const sec = i * 5 - 60;
      if (heat > 100) heat += drift + (random() - 0.5) * 12;
      const on = sec >= begin && sec < off, house = Array.from({ length: phases }, () => (random() - 0.5) * 4);
      for (const o of others) house[o.phase]! += o.kind[(start + i) % COUNT]!;
      house[pump]! += heat;
      if (on) house[own]! += watts * (1 + (random() - 0.5) * 0.04);
      m.add(i * STEP, house.map(Math.round));
      const r = sec < 0 ? null : m.result(60_000);
      // someone switches it off again once the screen asks for that
      if (r && !r.sure && on && off === Infinity) off = Math.max(sec, begin + 20) + 5 + random() * 15;
      if (r?.sure) { done = true; waited += sec; if (Math.abs(r.watts - watts) <= Math.max(5, 0.15 * watts)) right++; else wrong++; }
    }
  }
  const all = Number(tries), share = (x: number) => `${Math.round((100 * x) / all)}%`;
  console.log(`${phases === 3 ? 'per fase' : 'alleen totaal'}, ${size} watt: ${share(right)} goed, ${share(wrong)} fout, ${share(all - right - wrong)} niets, na ${Math.round(waited / Math.max(1, right + wrong))} seconden`);
}
