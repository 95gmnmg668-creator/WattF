import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { isIP } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { createGzip, gzipSync } from 'node:zlib';
import { z } from 'zod';
import { cookieFor, keyFrom } from './access.ts';
import { isFloor, lampsOn } from '../shared/lights.ts';
import { CHORES } from '../shared/points.ts';
import { tell } from './complain.ts';
import { isHome } from './adapters/http.ts';
import { NotNow } from './control/button.ts';
import { weekOf } from './logbook-report.ts';
import { settingsPatch } from './settings.ts';
import { LONGEST } from './own.ts';
import type { Running } from './setup.ts';
import { onceBody, roadBody, tripBody } from './trips.ts';
import { EXAMPLES } from './sim/house.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json' };
/** Text gets much smaller when it is packed. Pictures and letters already are. */
const PACKED = ['.html', '.js', '.css', '.svg', '.webmanifest'], takesGzip = (accepts: string | string[] | undefined) => /\bgzip\b(?!\s*;\s*q=0(?:\.0*)?\s*(?:,|$))/.test(String(accepts ?? ''));
/** The state goes to every open screen every five seconds. A short answer fits in one packet anyway. */
const WORTH_PACKING = 1400;
const demoPatch = z.object({ day: z.enum(Object.keys(EXAMPLES) as [string, ...string[]]).nullable(), hour: z.number().min(0).max(23.99).nullable() }).strict();

const askBody = z.object({ text: z.string().trim().min(1).max(300), previous: z.object({ why: z.string().max(300).nullable(), heating: z.string().max(200).nullable() }).partial().strict().optional() }).strict();
const removeBody = z.object({ remove: z.string().max(64) }).strict();
const codeBody = z.object({ code: z.string().max(20) }).strict();
const learnBody = z.object({ device: z.string().max(60), action: z.enum(['start', 'finish', 'stop', 'cancel', 'forget', 'seen']) }).strict();
const name = z.string().trim().min(1).max(LONGEST);
const applianceBody = z.union([z.object({ add: name }).strict(), z.object({ device: z.string().max(100), name }).strict(), z.object({ remove: z.string().max(100) }).strict()]);
const lookBody = z.object({ device: z.string().max(100), at: z.number().nullish() }).strict();
const startBody = z.object({ device: z.string().max(100), program: z.string().max(1000), at: z.number().nullable() }).strict();
const stopBody = z.object({ device: z.string().max(100), washing: z.boolean() }).strict();
const finishBody = z.union([z.object({ at: z.number(), action: z.enum(['seen', 'emptied']) }).strict(), z.object({ action: z.literal('full') }).strict()]);
const part = z.number().min(0).max(1);
const look = z.union([z.object({ brightness: z.number().min(1).max(100) }).strict(), z.object({ mirek: z.number().int().min(153).max(500) }).strict(), z.object({ color: z.object({ x: part, y: part }).strict() }).strict()]);
const which = { device: z.string().max(100), lamp: z.string().max(100) };
const lampBody = z.union([z.object({ ...which, on: z.boolean() }).strict(), z.object({ ...which, look }).strict()]);
const sceneBody = z.object({ device: z.string().max(100), scene: z.string().max(100), moving: z.boolean() }).strict();
const climateBody = z.union([z.object({ device: z.string().max(100), on: z.boolean(), mode: z.enum(['heating', 'cooling', 'fanOnly']).optional() }).strict(), z.object({ device: z.string().max(100), fan: z.union([z.enum(['auto', 'quiet']), z.number().int()]) }).strict(), z.object({ device: z.string().max(100), purify: z.boolean() }).strict(), z.object({ device: z.string().max(100), target: z.number() }).strict()]);
const tvBody = z.object({ device: z.string().max(100) }).strict();
const boostBody = z.union([z.object({ at: z.number() }).strict(), z.object({ now: z.literal(true) }).strict(), z.object({ stop: z.string().max(100) }).strict(), z.object({ id: z.string().max(100), yes: z.boolean() }).strict()]);
const calendarBody = z.object({ link: z.boolean() }).strict();
const binBody = z.union([z.object({ out: z.iso.date() }).strict(), z.object({ in: z.iso.date() }).strict(), z.object({ list: z.string().max(18_000).nullable() }).strict()]);
const tripsBody = z.union([z.object({ key: z.string().trim().regex(/^[\w-]{8,100}$/).nullable() }).strict(), z.object({ save: tripBody }).strict(), z.object({ once: onceBody }).strict(), z.object({ remove: z.number().int() }).strict(), z.object({ leave: z.number().int() }).strict()]);
/** The beginning of an address. */
const placeBody = z.object({ text: z.string().trim().min(3).max(120) }).strict();
const pointBody = z.union([z.object({ name: z.string().max(14), chore: z.enum(CHORES), day: z.iso.date().optional() }).strict(), z.object({ remove: z.number().int() }).strict()]);
const taskBody = z.object({ id: z.number().int(), done: z.boolean() }).strict();
/** What went wrong on a screen. */
const oopsBody = z.object({ text: z.string().max(4000) }).strict();
const updateBody = z.object({ at: z.number() }).strict();
const heatingAnswer = z.object({ id: z.string().max(200), yes: z.boolean() }).strict();

/** Only names that belong to a home network. Keeps websites from reaching WattF through a DNS trick. */
export function isLocalName(host: string | undefined, extra = (process.env.WATTF_HOSTS ?? '').split(',')): boolean {
  const name = (host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return !!name && (isIP(name) > 0 || !name.includes('.') || /\.(local|lan|home|internal|home\.arpa|fritz\.box)$/.test(name) || extra.includes(name));
}

/** A browser says which website asks. Only WattF's own screen may change something. */
const elsewhere = ({ origin, host }: http.IncomingHttpHeaders) => !!origin && (!URL.canParse(origin) || new URL(origin).host !== host);

class TooLong extends Error {}

async function readBody(req: http.IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 20_000) throw new TooLong('te groot');
  }
  return JSON.parse(text);
}

/**
 * `asked` is called each time a screen asks for the current state. In your own home every other device needs a key
 * first; the computer that runs WattF does not, and the example home has nothing to protect.
 */
export function createApp({ engine, access, version: watch, station }: Pick<Running, 'engine' | 'access'> & Partial<Pick<Running, 'version' | 'station'>>, webDir: string, asked?: () => void): http.Server {
  const page = join(webDir, 'index.html');
  // names the files of this build, so it changes with every new version of the screen
  const version = existsSync(page) ? createHash('sha256').update(readFileSync(page)).digest('hex').slice(0, 16) : '';
  return http.createServer((req, res) => {
    const json = (status: number, body: unknown) => {
      const text = JSON.stringify(body), packed = text.length > WORTH_PACKING && takesGzip(req.headers['accept-encoding']);
      res.writeHead(status, { ...(packed && { 'content-encoding': 'gzip', vary: 'accept-encoding' }), 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(packed ? gzipSync(text) : text);
    };
    void handle().catch((e: unknown) => {
      console.error(e);
      tell('Een verzoek van het scherm lukt niet', e);
      if (!res.headersSent) json(500, { error: 'Er ging iets mis in WattF' });
    });

    async function handle() {
      const path = new URL(req.url ?? '/', 'http://wattf').pathname;
      // only from this computer and the home network, also when a router would let someone in
      const from = (req.socket.remoteAddress ?? '.').replace(/^::ffff:/, '');
      if (!isHome(from)) return json(403, { error: 'Alleen vanaf je eigen netwerk' });
      if (!isLocalName(req.headers.host)) return json(403, { error: 'Onbekend adres' });
      const key = keyFrom(req.headers.cookie), browser = req.headers['user-agent'], known = !!access?.knows(key, undefined, browser);
      if (path === '/api/enter' && access && req.method === 'POST') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const typed = codeBody.safeParse(body);
        if (!typed.success) return json(400, { error: z.prettifyError(typed.error) });
        const answer = access.enter(typed.data.code, undefined, browser);
        if (answer === 'wait') return json(429, { error: 'Te vaak een verkeerde code' });
        if (answer === 'wrong') return json(403, { error: 'Verkeerde code' });
        res.setHeader('set-cookie', cookieFor(answer.key));
        return json(200, {});
      }
      // a phone hands in the calendar with a key that opens nothing else, and gets nothing back but a number
      const box = engine.calendar, delivering = /^\/api\/agenda\/([\w-]{1,100})$/.exec(path)?.[1];
      if (delivering && box && req.method === 'POST') {
        if (elsewhere(req.headers) || !box.knows(delivering)) return json(403, { error: 'Dit adres werkt niet meer. Koppel de agenda opnieuw in WattF.' });
        let body: unknown;
        try { body = await readBody(req); } catch (e) { return json(400, { error: box.refuse(e instanceof TooLong ? 'Dit zijn te veel afspraken. Kies de komende 7 dagen.' : 'Kies JSON bij het versturen.') }); }
        const answer = box.deliver(body, engine.now());
        return typeof answer === 'string' ? json(400, { error: answer }) : json(200, { afspraken: answer });
      }
      if (path.startsWith('/api/') && access && !known && !/^(127\.|::1$)/.test(from)) return json(401, { error: 'Vul eerst de code in' });
      if (path === '/api/state' && req.method === 'GET') { asked?.(); if (version) res.setHeader('x-wattf-version', version); return json(200, engine.state()); }
      // whoever is already in may let another device in
      if (path === '/api/code' && access && req.method === 'GET') return json(200, { code: access.code });
      if (path === '/api/devices' && access && req.method === 'GET') return json(200, access.list(key));
      if (path === '/api/devices' && access && req.method === 'PUT') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const wish = removeBody.safeParse(body);
        if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
        access.remove(wish.data.remove);
        return json(200, access.list(key));
      }
      if (path === '/api/backup' && engine.backup && req.method === 'GET') return engine.backup.send(res);
      if (path === '/api/update' && req.method === 'POST') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        await watch?.lookSoon();
        return json(200, {});
      }
      if (path === '/api/update' && req.method === 'PUT') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const wish = updateBody.safeParse(body);
        if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
        // a restart would throw the recording away
        const why = engine.recogniser?.recording ? 'Er loopt nog een opname. Rond die eerst af.' : await watch?.approve(wish.data.at);
        return why === null ? json(200, engine.state()) : json(409, { error: why ?? 'Dat kan hier niet.' });
      }
      if (path === '/api/oops' && req.method === 'POST') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const oops = oopsBody.safeParse(body);
        if (!oops.success) return json(400, { error: z.prettifyError(oops.error) });
        engine.logbook?.error(oops.data.text, undefined, 'screen');
        return json(200, {});
      }
      if (path === '/api/logbook' && req.method === 'GET') {
        const book = engine.logbook, now = Date.now();
        if (!book) return json(404, { error: 'De voorbeeldwoning heeft geen logboek' });
        const devices = engine.hub.devices().filter((d) => d.availability !== 'unlinked').map((d) => ({ about: book.of(d.id), name: d.name }));
        return json(200, weekOf(book.since(now - 30 * 86_400_000), devices, book.begun(), now));
      }
      if (path === '/api/station' && req.method === 'GET') { const orbit = await station?.current(); return json(200, orbit ? { orbit, place: engine.place } : null); }
      if (path === '/api/ask' && req.method === 'POST') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const question = askBody.safeParse(body);
        if (!question.success) return json(400, { error: z.prettifyError(question.error) });
        return json(200, engine.ask(question.data.text, question.data.previous));
      }
      if (path === '/api/places' && req.method === 'POST') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const typed = placeBody.safeParse(body);
        if (!typed.success) return json(400, { error: z.prettifyError(typed.error) });
        return json(200, { names: engine.demo ? [] : await engine.trips.suggest(typed.data.text) });
      }
      if (path === '/api/road' && req.method === 'POST') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const asked = roadBody.safeParse(body);
        if (!asked.success) return json(400, { error: z.prettifyError(asked.error) });
        if (engine.demo) return json(404, { error: 'De voorbeeldwoning heeft geen kaart' });
        const road = await engine.trips.road(asked.data, engine.now());
        return typeof road === 'string' ? json(400, { error: road }) : json(200, road);
      }
      if (path === '/api/agenda' && req.method === 'PUT') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const wish = calendarBody.safeParse(body);
        if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
        if (!box) return json(404, { error: 'De voorbeeldwoning heeft een eigen agenda' });
        if (wish.data.link) return json(200, { path: `/api/agenda/${box.link()}` });
        box.unlink();
        return json(200, {});
      }
      if ((path === '/api/look' && req.method === 'POST') || (['/api/start', '/api/stop'].includes(path) && req.method === 'PUT')) {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const looking = path === '/api/look', stopping = path === '/api/stop', wish = (looking ? lookBody : stopping ? stopBody : startBody).safeParse(body);
        if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
        const button = engine.starts.get(wish.data.device);
        if (!button) return json(404, { error: 'WattF mag de vaatwasser niet bedienen' });
        try {
          if (looking) return json(200, await button.look(lookBody.parse(body).at));
          if (stopping) await button.stop(stopBody.parse(body).washing);
          else {
            const { program, at } = startBody.parse(body);
            await button.start(program, at);
          }
          return json(200, engine.state());
        } catch (e) {
          if (e instanceof NotNow) return json(409, { error: e.message });
          throw e;
        }
      }
      if (['/api/settings', '/api/demo', '/api/heating', '/api/learn', '/api/appliance', '/api/lamp', '/api/scene', '/api/climate', '/api/tv', '/api/finish', '/api/boost', '/api/bins', '/api/tasks', '/api/points', '/api/trips'].includes(path) && req.method === 'PUT') {
        if (elsewhere(req.headers)) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        if (path === '/api/settings') {
          const patch = settingsPatch.safeParse(body);
          if (!patch.success) return json(400, { error: z.prettifyError(patch.error) });
          const before = engine.household();
          engine.settings.update(patch.data);
          engine.points.renamed(before, engine.household());
          if ('place' in patch.data) await engine.refresh();
        } else if (path === '/api/learn') {
          const wish = learnBody.safeParse(body);
          if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
          if (!engine.recogniser?.[wish.data.action](wish.data.device)) return json(409, { error: 'Dat kan nu niet' });
        } else if (path === '/api/appliance') {
          const wish = applianceBody.safeParse(body);
          if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
          const { data } = wish;
          if (!('add' in data ? engine.addAppliance(data.add) : 'name' in data ? engine.renameAppliance(data.device, data.name) : engine.removeAppliance(data.remove))) return json(409, { error: 'Dat kan nu niet' });
        } else if (path === '/api/lamp') {
          const wish = lampBody.safeParse(body);
          if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
          const { device, lamp } = wish.data, lamps = engine.lamps.get(device);
          if (!lamps) return json(404, { error: 'WattF mag hier geen lampen schakelen' });
          // only what the screen shows
          const groups = engine.hub.devices().find((d) => d.id === device)?.report.groups ?? [], together = 'on' in wish.data && isFloor(lamp) ? lampsOn(groups, lamp) : [];
          if (!together.length && !engine.hub.devices().some((d) => d.id === device && [...d.report.lamps ?? [], ...d.report.groups ?? []].some((l) => l.id === lamp))) return json(409, { error: 'Deze lamp staat niet op het scherm' });
          const done = 'look' in wish.data ? lamps.look(lamp, wish.data.look, 'person') : together.length ? lamps[wish.data.on ? 'back' : 'off'](together, lamp, 'person') : lamps.set(lamp, wish.data.on, 'person');
          if ((await done).status === 'confirmed') await engine.hub.refresh(device);
        } else if (path === '/api/scene') {
          const wish = sceneBody.safeParse(body);
          if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
          const { device, scene, moving } = wish.data, lamps = engine.lamps.get(device);
          if (!lamps) return json(404, { error: 'WattF mag hier geen lampen schakelen' });
          if (!engine.hub.devices().some((d) => d.id === device && d.report.scenes?.some((s) => s.id === scene))) return json(409, { error: 'Dit thema staat niet op het scherm' });
          if ((await lamps.scene(scene, moving, 'person')).status === 'confirmed') await engine.hub.refresh(device);
        } else if (path === '/api/climate') {
          const wish = climateBody.safeParse(body);
          if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
          const { device, ...what } = wish.data, control = engine.settings.current.operateDaikin && engine.climate.get(device);
          if (!control) return json(404, { error: 'WattF mag dit apparaat niet bedienen' });
          if (!await control.set(what, 'person', { allowed: () => engine.settings.current.operateDaikin })) return json(409, { error: 'De vorige opdracht loopt nog' });
        } else if (path === '/api/tv') {
          const wish = tvBody.safeParse(body);
          if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
          if (!await engine.turnOff(wish.data.device)) return json(404, { error: 'WattF mag deze tv niet uitzetten' });
        } else if (path === '/api/boost') {
          const wish = boostBody.safeParse(body);
          if (!wish.success) return json(400, { error: z.prettifyError(wish.error) });
          if (!engine.boost) return json(404, { error: 'WattF mag de boiler niet bedienen' });
          // an answer to an older question, or a moment that has passed, changes nothing: the screen then shows what is true now
          if ('at' in wish.data) engine.planBoost(wish.data.at);
          else if ('now' in wish.data) engine.planBoost('now');
          else if ('stop' in wish.data) engine.stopBoost(wish.data.stop);
          else engine.answerBoost(wish.data.id, wish.data.yes);
        } else if (path === '/api/finish') {
          const tap = finishBody.safeParse(body);
          if (!tap.success) return json(400, { error: z.prettifyError(tap.error) });
          engine.dishes(tap.data);
        } else if (path === '/api/bins') {
          const wish = binBody.safeParse(body);
          if (!wish.success) return json(400, { error: 'Deze lijst kan WattF niet lezen.' });
          if ('out' in wish.data) engine.bins.putOut(wish.data.out);
          else if ('in' in wish.data) engine.bins.bringIn(wish.data.in);
          else if (engine.demo) return json(404, { error: 'De voorbeeldwoning heeft eigen dagen' });
          else if (wish.data.list == null) engine.bins.forget();
          else {
            const problem = engine.bins.replace(wish.data.list, engine.now());
            if (problem) return json(400, { error: problem });
          }
        } else if (path === '/api/tasks') {
          const tap = taskBody.safeParse(body);
          if (!tap.success) return json(400, { error: z.prettifyError(tap.error) });
          engine.tasks.tick(tap.data.id, tap.data.done, engine.now());
        } else if (path === '/api/points') {
          const tap = pointBody.safeParse(body);
          if (!tap.success) return json(400, { error: z.prettifyError(tap.error) });
          if ('remove' in tap.data) engine.points.take(tap.data.remove);
          else if (!engine.household().includes(tap.data.name)) return json(404, { error: 'Deze naam staat niet bij Instellingen' });
          else engine.points.give(tap.data.name, tap.data.chore, engine.now(), tap.data.day);
        } else if (path === '/api/trips') {
          const wish = tripsBody.safeParse(body);
          if (!wish.success) return json(400, { error: 'Vul alles in. Aankomen kan vanaf 03:00.' });
          const { data } = wish, now = engine.now();
          if ('leave' in data) engine.leave(data.leave);
          else if (engine.demo) return json(404, { error: 'De voorbeeldwoning heeft een eigen vertrektijd' });
          else if ('remove' in data) engine.trips.remove(data.remove);
          else if ('key' in data && data.key == null) engine.trips.forget();
          else {
            const problem = 'once' in data ? engine.trips.once(data.once, now) : 'save' in data ? await engine.trips.save(data.save, now) : await engine.trips.link(data.key!, now);
            if (problem) return json(400, { error: problem });
          }
        } else if (path === '/api/heating') {
          const answer = heatingAnswer.safeParse(body);
          if (!engine.demo && !engine.heater) return json(404, { error: 'WattF mag de verwarming niet bedienen' });
          if (!answer.success) return json(400, { error: z.prettifyError(answer.error) });
          // an answer to an older question changes nothing: the screen then simply shows the current one
          engine.answerHeating(answer.data.id, answer.data.yes);
        } else {
          const patch = demoPatch.safeParse(body);
          if (!engine.demo) return json(404, { error: 'Alleen in de voorbeeldwoning' });
          if (!patch.success) return json(400, { error: z.prettifyError(patch.error) });
          engine.show(patch.data.day, patch.data.hour);
          await engine.hub.poll(true);
        }
        return json(200, engine.state());
      }
      if (path.startsWith('/api/') || (req.method !== 'GET' && req.method !== 'HEAD')) return json(404, { error: 'Bestaat niet' });
      const wanted = join(webDir, normalize(decodeURIComponent(path)));
      const file = wanted.startsWith(webDir) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(webDir, 'index.html');
      if (!existsSync(file)) return json(404, { error: 'Het scherm is nog niet gebouwd. Gebruik npm start.' });
      if (known && file.endsWith('index.html')) res.setHeader('set-cookie', cookieFor(key!));
      const packs = PACKED.includes(extname(file)), packed = packs && takesGzip(req.headers['accept-encoding']);
      res.writeHead(200, {
        ...(packs && { vary: 'accept-encoding' }), ...(packed && { 'content-encoding': 'gzip' }),
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
        'cache-control': file.includes(join('dist', 'assets')) ? 'public, max-age=31536000, immutable' : 'no-cache',
        'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'"
      });
      const read = createReadStream(file);
      // who leaves halfway needs nothing any more
      res.on('close', () => read.destroy());
      (packed ? read.pipe(createGzip()) : read).pipe(res);
    }
  });
}
