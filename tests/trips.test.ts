import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { startWattf } from '../server/setup.ts';
import { fetchDrive, findSpot, suggestSpots } from '../server/sources/traffic.ts';
import { TripBox, type Roads } from '../server/trips.ts';
import { HOUR } from '../shared/time.ts';
import { arrivalOn, crowdOf, timesText, tripNotice, tripText, type Trip } from '../shared/trips.ts';
import { market, weather } from './helpers.ts';

const MIN = 60_000, folder = () => mkdtempSync(join(tmpdir(), 'wattf-trips-')), at = (time: string, day = '2030-01-16') => Date.parse(`${day}T${time}:00+01:00`);
// invented people and places. 16 January 2030 is a Wednesday
const spot = (name: string) => ({ name, lat: 52, lon: 5 }), TRIP: Trip = { id: 1, name: 'Robin', from: spot('A'), to: spot('B'), times: { 1: 510, 3: 510 }, usual: 28 * 60 };
const drive = (minutes: number, now: number, usual = 28) => ({ at: now, seconds: minutes * 60, usual: usual * 60 });
const say = (minutes: number | null, time: string) => { const now = at(time), n = tripNotice(TRIP, minutes == null ? null : drive(minutes, now), now); return n && Object.values(tripText(n)).join(' '); };
const KEY = 'verzonnen-sleutel', WISH = { id: null, name: 'Robin', from: 'Kerkstraat 1', to: 'Dorpsplein 2', times: { 3: 510, 1: 510 } };

describe('the message', () => {
  it('tells an hour ahead when to leave, and how busy it is', () => {
    expect(say(28, '07:01')).toBeNull();
    expect(say(28, '07:02')).toBe('Robin, vertrek vandaag om 08:02. Normaal verkeer, 28 minuten rijden');
    expect(say(34, '07:20')).toBe('Robin, vertrek vandaag om 07:56. Iets drukker, 6 minuten langer dan normaal');
    expect(say(40, '07:20')).toBe('Robin, vertrek vandaag om 07:50. Druk, 12 minuten langer dan normaal');
    expect(say(53, '07:20')).toBe('Robin, vertrek vandaag om 07:37. Heel druk, 25 minuten langer dan normaal');
  });
  it('then says to go, how late it gets, and stops after half an hour', () => {
    expect(say(40, '07:50')).toBe('Robin, je moet nu weg. Druk op de weg. Zo ben je er om 08:30.');
    expect(say(28, '08:02')).toBe('Robin, je moet nu weg. Zo ben je er om 08:30.');
    expect(say(40, '07:57')).toBe('Robin, je komt 7 min te laat. Als je nu vertrekt, ben je er om 08:37.');
    expect([say(40, '08:19'), say(40, '08:20')]).toEqual([expect.any(String), null]);
  });
  it('counts with the usual time when the traffic is unknown or old, and says so', () => {
    expect(say(null, '07:20')).toBe('Robin, vertrek vandaag om 08:02. Drukte onbekend, gerekend met 28 minuten');
    expect(tripNotice(TRIP, drive(40, at('07:20') - 21 * MIN), at('07:20'))).toMatchObject({ crowd: 'unknown', leave: at('08:02') });
  });
  it('shows only on the chosen days', () => {
    expect(['14', '15', '16', '19'].map((d) => !!tripNotice(TRIP, null, at('07:30', `2030-01-${d}`)))).toEqual([true, false, true, false]);
  });
  it('has its own time on every day', () => {
    const trip = { ...TRIP, times: { 1: 510, 2: 510, 4: 555, 5: 510 } };
    expect(['14', '17'].map((d) => new Date(arrivalOn(trip, at('06:00', `2030-01-${d}`))!).toISOString().slice(11, 16))).toEqual(['07:30', '08:15']);
    expect([timesText(trip.times), timesText({ 3: 540 }), timesText(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, 510])))]).toEqual(['ma, di en vr om 08:30, do om 09:15', 'wo om 09:00', 'elke dag om 08:30']);
  });
  it('is right on the days the clock changes', () => {
    expect(arrivalOn({ times: { 7: 510 } }, Date.parse('2030-03-31T00:30:00+01:00'))).toBe(Date.parse('2030-03-31T08:30:00+02:00'));
    expect(arrivalOn({ times: { 7: 510 } }, Date.parse('2030-10-27T00:30:00+02:00'))).toBe(Date.parse('2030-10-27T08:30:00+01:00'));
  });
  it('does not call a few minutes on a short road a jam', () => {
    expect([[8, 6], [12, 8], [16, 10], [20, 10], [62, 60]].map(([n, u]) => crowdOf(n! * 60, u! * 60))).toEqual(['normal', 'busier', 'busy', 'jammed', 'normal']);
  });
});

/** Roads that answer from a list: minutes now, and what they mostly take. */
function roads(now: [number, number] = [28, 28], later: [number, number] = now) {
  const asked: { now: number; leave?: number }[] = [], fake = { now, later, down: false };
  const all: Roads = {
    suggest: async (text) => { if (fake.down) throw new Error('stil'); return [`${text} 1, Voorbeeldstad`]; },
    find: async (text) => (text.includes('nergens') ? null : spot(`${text}, Voorbeeldstad`)),
    drive: async (_from, _to, _key, t, leave) => { if (fake.down) throw new Error('stil'); asked.push({ now: t, leave }); const [s, u] = leave ? fake.later : fake.now; return drive(s, t, u); }
  };
  return { all, asked, fake };
}

describe('the box', () => {
  it('needs a key, looks up the addresses and keeps everything for the owner of the computer', async () => {
    const dir = folder(), { all } = roads(), box = new TripBox(dir, all), night = at('02:00');
    expect(await box.save(WISH, night)).toContain('sleutel');
    expect([await box.link(KEY, night), await box.save(WISH, night)]).toEqual([null, null]);
    expect(await box.save({ ...WISH, to: 'nergens' }, night)).toContain('"nergens"');
    const { list, key } = new TripBox(dir, all).status(night);
    expect([key, list]).toEqual([true, [{ id: 1, name: 'Robin', from: 'Kerkstraat 1, Voorbeeldstad', to: 'Dorpsplein 2, Voorbeeldstad', times: { 1: 510, 3: 510 }, usual: 1680 }]]);
    expect(statSync(join(dir, 'vertrek.json')).mode & 0o777).toBe(0o600);
    box.forget();
    expect(readFileSync(join(dir, 'vertrek.json'), 'utf8')).not.toMatch(/Kerkstraat|sleutel/);
  });
  it('keeps what was filled in when there was one time for all days', () => {
    const dir = folder();
    writeFileSync(join(dir, 'vertrek.json'), JSON.stringify({ key: KEY, last: 1, gone: {}, list: [{ id: 1, name: 'Robin', from: spot('A'), to: spot('B'), days: [1, 3], arrive: 510, usual: 1680 }] }));
    expect(new TripBox(dir, roads().all).status(at('02:00'))).toMatchObject({ key: true, list: [{ id: 1, name: 'Robin', from: 'A', times: { 1: 510, 3: 510 } }] });
  });
  it('changes a trip without searching again for what stayed the same', async () => {
    const { all } = roads(), box = new TripBox(null, all);
    await box.link(KEY, 0); await box.save(WISH, at('02:00'));
    all.find = () => Promise.reject(new Error('niet nodig'));
    expect(await box.save({ ...WISH, id: 1, from: 'Kerkstraat 1, Voorbeeldstad', to: 'Dorpsplein 2, Voorbeeldstad', times: { 1: 540, 4: 555 } }, at('02:00'))).toBeNull();
    expect(box.status(at('02:00')).list).toMatchObject([{ id: 1, times: { 1: 540, 4: 555 } }]);
  });
  it('asks only around the departure, every five minutes, and not for who is gone', async () => {
    const { all, asked } = roads(), box = new TripBox(null, all);
    await box.link(KEY, 0); await box.save(WISH, at('02:00'));
    const count = async (time: string, day?: string) => { asked.length = 0; await box.tick(at(time, day)); return asked.length; };
    expect([await count('06:30'), await count('07:30', '2030-01-15'), await count('07:30'), await count('07:34'), await count('07:55')]).toEqual([0, 0, 2, 0, 1]);
    box.leave(1, at('07:56'));
    expect([await count('08:01'), box.status(at('08:01')).notices.length]).toEqual([0, 0]);
    // on Monday it starts again
    expect(await count('07:30', '2030-01-21')).toBe(2);
  });
  it('adds the delay of now to what the road mostly takes later on', async () => {
    const { all } = roads([30, 24], [28, 28]), box = new TripBox(null, all);
    await box.link(KEY, 0); await box.save(WISH, at('02:00'));
    await box.tick(at('07:10'));
    expect(box.status(at('07:10')).notices).toMatchObject([{ minutes: 34, extra: 6, crowd: 'busier', leave: at('07:56') }]);
  });
  it('still warns when TomTom does not answer', async () => {
    const { all, fake } = roads([40, 28]), box = new TripBox(null, all);
    await box.link(KEY, 0); await box.save(WISH, at('02:00'));
    fake.down = true;
    expect(await box.suggest('kerk')).toEqual([]);
    await box.tick(at('07:30'));
    expect([box.status(at('07:30')).notices[0]?.crowd, box.traffic?.ok]).toEqual(['unknown', false]);
  });
});

describe('the services', () => {
  it('sends TomTom a rough place and never shows the key in an error', async () => {
    const seen: string[] = []; let status = 200;
    const server = http.createServer((req, res) => {
      seen.push(req.url!);
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(req.url!.startsWith('/bzk')
        ? { response: { docs: [{ type: 'weg', weergavenaam: 'Kerkstraat, Voorbeeldstad', centroide_ll: 'POINT(5.1 52.1)', straatnaam: 'Kerkstraat', woonplaatsnaam: 'Voorbeeldstad' }, { type: 'adres', weergavenaam: 'Kerkstraat 1, Voorbeeldstad', centroide_ll: 'POINT(5.123456 52.654321)', straatnaam: 'Kerkstraat', huis_nlt: '1', woonplaatsnaam: 'Voorbeeldstad' }] } }
        : { routes: [{ summary: { travelTimeInSeconds: 2400, historicTrafficTravelTimeInSeconds: 1680 } }] }));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, home = (await findSpot('Kerkstraat 1', base))!;
    expect([home, (await findSpot('Kerkstraat', base))!.name]).toEqual([{ name: 'Kerkstraat 1, Voorbeeldstad', lat: 52.654, lon: 5.123 }, 'Kerkstraat, Voorbeeldstad']);
    expect(await fetchDrive(home, spot('B'), KEY, 5, at('07:50'), base)).toEqual({ at: 5, seconds: 2400, usual: 1680 });
    expect(seen.at(-1)).toMatch(/^\/routing\/1\/calculateRoute\/52\.654,5\.123:52,5\/json\?key=verzonnen-sleutel&.*departAt=2030-01-16T06%3A50%3A00Z/);
    for (status of [403, 429, 400, 500]) await expect(fetchDrive(home, home, KEY, 0, undefined, base)).rejects.toThrow(/^(?!.*sleutel-|.*verzonnen).+$/);
    server.close(); server.closeAllConnections();
  });
});

describe('the address that someone typed', () => {
  // invented streets, in the order and with the fields of PDOK
  const place = (type: string, street: string | undefined, number: string | undefined, town: string, lat: number, more = {}) =>
    ({ type, weergavenaam: type === 'woonplaats' ? `${town}, Voorbeeldgemeente, Voorbeeldprovincie` : `${street}${number ? ` ${number}` : ''}, ${town}`, centroide_ll: `POINT(5 ${lat})`, straatnaam: street, huis_nlt: number, woonplaatsnaam: town, gemeentenaam: 'Voorbeeldgemeente', provincienaam: 'Voorbeeldprovincie', ...more });
  const look = async (text: string, docs: object[]) => {
    const server = http.createServer((_req, res) => { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ response: { docs } })); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try { return await findSpot(text, `http://127.0.0.1:${(server.address() as AddressInfo).port}`).then((s) => s && s.name, (e: Error) => e.message); } finally { server.close(); server.closeAllConnections(); }
  };
  const street = place('weg', 'Verzonnenlaan', undefined, 'Voorbeeldstad', 52), other = place('adres', 'Verzonnenplein', '7', 'Voorbeeldstad', 53);

  it('never becomes a different street, also when PDOK does not know the number', async () => {
    expect(await look('Verzonnenlaan 7, Voorbeeldstad', [street, other])).toBe('Verzonnenlaan, Voorbeeldstad');
    expect(await look('Verzonnenlaan 7, Voorbeeldstad', [other])).toBe('WattF vindt "Verzonnenlaan 7, Voorbeeldstad" niet precies. Bedoel je Verzonnenplein 7, Voorbeeldstad?');
    expect(await look('Nieuwe Verzonnenlaan 7 Voorbeeldstad', [street])).toContain('niet precies');
  });
  it('is the same with other capitals, dots, spaces and order', async () => {
    const home = place('adres', 'Mr. A.B. Verzonnenstraat', '12A', "'s-Gravenhage", 52, { postcode: '0000XX' });
    for (const text of ["mr ab verzonnenstr. 12 a, den haag", "Mr. A.B. Verzonnenstraat 12A, 0000 XX 's-Gravenhage", 'Den Haag, Mr. A.B. Verzonnenstraat 12a', '0000XX 12a']) expect(await look(text, [other, home])).toBe(home.weergavenaam);
    expect(await look('Mr. A.B. Verzonnenstraat 12 Den Haag', [home])).toContain('niet precies');
  });
  it('asks for the town when the street is in more than one', async () => {
    const docs = [other, place('adres', 'Verzonnenlaan', '7', 'Voorbeeldstad', 52), place('adres', 'Verzonnenlaan', '7', 'Voorbeelddorp', 53)];
    expect(await look('Verzonnenlaan 7', docs)).toMatch(/^"Verzonnenlaan 7" bestaat in meer plaatsen/);
    expect(await look('Verzonnenlaan 7 Voorbeelddorp', docs)).toBe('Verzonnenlaan 7, Voorbeelddorp');
  });
  it('takes what was picked from the list, also when its name is odd', async () => {
    const town = place('woonplaats', undefined, undefined, 'Voorbeeldstad', 52), odd = place('weg', 'Verzonnenlaan', undefined, 'Voorbeeldstad', 52, { weergavenaam: 'Verzonnenlaan (oud), Voorbeeldstad' });
    expect([await look(town.weergavenaam, [other, town]), await look(odd.weergavenaam, [other, odd])]).toEqual(['Voorbeeldstad', odd.weergavenaam]);
    const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ response: { docs: req.url!.includes('/suggest?q=verz') ? [street, street, other] : [] } })); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    expect(await suggestSpots('verz', `http://127.0.0.1:${(server.address() as AddressInfo).port}`)).toEqual(['Verzonnenlaan, Voorbeeldstad', 'Verzonnenplein 7, Voorbeeldstad']);
    server.close(); server.closeAllConnections();
  });
  it('can be only a town, and nothing at all', async () => {
    expect([await look('Voorbeeldstad', [street, place('woonplaats', undefined, undefined, 'Voorbeeldstad', 52)]), await look('Nergens', [])]).toEqual(['Voorbeeldstad', null]);
  });
});

describe('over the home network', () => {
  it('takes a key and a trip, never gives the key back, and hides the message after a tap', async () => {
    let now = at('02:00');
    const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(now - 24 * HOUR, 72, () => ({})) };
    const running = await startWattf({ dir: folder(), sources, roads: roads([40, 28]).all, clock: () => now, only: { location: { lat: 52, lon: 5 }, solarKwp: 0, devices: [] } });
    const server = createApp(running, folder());
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const put = async (body: unknown, headers = {}) => { const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/trips`, { method: 'PUT', headers, body: JSON.stringify(body) }); return { status: res.status, text: await res.text() }; };
    try {
      expect((await put({ key: 'kort' })).status).toBe(400);
      expect((await put({ key: KEY }, { origin: 'https://elders.example' })).status).toBe(403);
      const places = async (body: unknown, headers = {}) => { const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/places`, { method: 'POST', headers, body: JSON.stringify(body) }); return [res.status, res.ok && await res.json()]; };
      // without a key nobody can add anything, so nothing leaves the house
      expect([await places({ text: 'kerk' }), await places({ text: 'ke' }), await places({ text: 'kerk' }, { origin: 'https://elders.example' })]).toEqual([[200, { names: [] }], [400, false], [403, false]]);
      const linked = await put({ key: KEY });
      expect(await places({ text: 'kerk' })).toEqual([200, { names: ['kerk 1, Voorbeeldstad'] }]);
      expect([linked.status, linked.text.includes(KEY)]).toEqual([200, false]);
      for (const times of [{ 1: 60 }, { 8: 510 }, {}]) expect((await put({ save: { ...WISH, times } })).status).toBe(400);
      expect((await put({ save: WISH })).status).toBe(200);
      now = at('07:51');
      await running.engine.trips.tick(now);
      expect(running.engine.state().trips.notices).toMatchObject([{ phase: 'now', crowd: 'busy' }]);
      expect(running.engine.state().sources.at(-1)).toMatchObject({ id: 'traffic', ok: true });
      expect((await put({ leave: 1 })).status).toBe(200);
      expect(running.engine.state().trips.notices).toEqual([]);
      expect((await put({ remove: 1 })).status).toBe(200);
      expect(running.engine.state().trips.list).toEqual([]);
    } finally { server.close(); server.closeAllConnections(); await running.stop(); }
  });
});
