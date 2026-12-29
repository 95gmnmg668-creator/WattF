import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWattf, type Running } from '../server/setup.ts';
import { answer, type Previous } from '../shared/voice/answer.ts';
import { outlook } from '../shared/voice/outlook.ts';
import { sayAbout, sayDegrees, sayEuro, sayTime } from '../shared/voice/speak.ts';
import { clean, understand } from '../shared/voice/understand.ts';
import { localHour } from '../shared/time.ts';
import { at, slots, weather } from './helpers.ts';
import sentences from './voice-sentences.json';

const ROOMS = ['Kamer A', 'Kamer B', 'Woonkamer'];
const intent = (s: string) => { const m = understand(s, ROOMS); return m.intent === 'level' ? m.level : m.intent; };

describe('understanding', () => {
  it.each([
    ['Hey, alle lichten uit', 'switch'],
    ['Hey, zorg dat het een beetje zuinig is', 'zuinig'],
    ['Hey, wat moet ik doen om een beetje zuinig te leven vandaag?', 'today'],
    ['Hoe zien de voorspellingen eruit?', 'forecast'],
    ['Wat is handig om in te stellen?', 'setup'],
    ['Voorkeursprogramma\'s op basis van de voorspellingen', 'setup'],
    ['zo zuinig mogelijk', 'streng'],
    ['kan de was nu aan?', 'when'],
    ['wanneer kan ik het beste de vaatwasser aanzetten', 'when'],
    ['wat kost het nu', 'cost'],
    ['hoe wordt het morgen', 'forecast'],
    ['staat er nog licht aan', 'status'],
    ['waarom', 'why'],
    ['laat maar', 'no'],
    ['speel muziek', 'unsure']
  ])('%s', (sentence, expected) => { expect(intent(sentence)).toBe(expected); });

  it('understands every sentence the rules were made for', () => {
    for (const [expected, list] of Object.entries(sentences.learned)) for (const s of list) expect(intent(s), s).toBe(expected);
  });
  it('never takes a question or a remark for an order', () => {
    for (const set of [sentences.learned, sentences.fresh]) for (const [expected, list] of Object.entries(set)) if (expected !== 'switch') for (const s of list) expect(intent(s), s).not.toBe('switch');
  });
  it('recognises its own name the way speech recognition writes it', () => {
    for (const name of ['WattF', 'Wat F', 'watt f', 'Hey Wat F,', 'hé WattF']) expect(clean(`${name} alle lichten uit`)).toBe('alle lichten uit');
    expect(clean('wat kost het nu')).toBe('wat kost het nu');
  });
  it('picks out rooms, exceptions and delays', () => {
    expect(understand('doe het licht in de woonkamer uit', ROOMS)).toMatchObject({ on: false, rooms: ['Woonkamer'], except: [] });
    expect(understand('alle lampen uit behalve in kamer b', ROOMS)).toMatchObject({ rooms: [], except: ['Kamer B'] });
    expect(understand('lichten uit over tien minuten', ROOMS)).toMatchObject({ delay: 10 });
    expect(understand('over 2 uur het licht aan', ROOMS)).toMatchObject({ on: true, delay: 120 });
    expect(understand('doe het licht en de tv uit', ROOMS)).toMatchObject({ kinds: ['lights', 'tv'] });
  });
  it('never turns "niet uit" into "uit"', () => {
    for (const s of ['doe het licht niet uit', 'niet de lampen uit', 'zet de tv nooit uit']) expect(understand(s, ROOMS)).toEqual({ intent: 'unsure', reason: 'negation' });
  });
});

describe('speaking', () => {
  it('says amounts, degrees and times the way people do', () => {
    expect([0.28, 1, 1.18, 3.02, 0.001].map(sayEuro)).toEqual(['28 cent', '1 euro', '1 euro 18', '3 euro en 2 cent', 'niets']);
    expect(sayAbout(3.02)).toBe('3 euro');
    expect([1, -1, 6.4, -0.2].map(sayDegrees)).toEqual(['1 graad', 'min 1 graad', '6 graden', '0 graden']);
    expect(sayTime(at(17.5), at(9))).toBe('vanmiddag om half zes');
    expect(sayTime(at(22.25), at(9))).toBe('vanavond om kwart over tien');
    expect(sayTime(at(26), at(20))).toBe('vannacht om twee uur');
    expect(sayTime(at(34), at(20))).toBe('morgenochtend om tien uur');
  });
});

describe('outlook', () => {
  it('names the dearest hour, not only the start of the peak', () => {
    const v = outlook(at(0), at(24), slots(Array.from({ length: 48 }, (_, h) => (h === 18 ? 1.2 : h >= 16 && h < 21 ? 0.6 : h < 6 ? 0.1 : 0.3))), weather(at(0), 24))!;
    expect(v.peak).toMatchObject({ start: at(16), end: at(21), top: at(18), price: 1.2 });
    expect(v.cheapest).toMatchObject({ start: at(0), end: at(3) });
    expect(v.known).toBe(true);
  });
  it('is empty without prices', () => { expect(outlook(at(0), at(24), [], [])).toBeNull(); });
});

describe('answers in the imitated home', () => {
  let app: Running;
  const none = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] };
  beforeAll(async () => { app = await startWattf({ dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources: none }); });
  afterAll(() => app.stop());
  const on = async (day: string | null, hour: number | null) => { app.engine.show(day, hour); await app.engine.hub.poll(true); };
  const ask = (s: string, previous?: Previous) => app.engine.ask(s, previous);
  const device = (kind: string) => app.engine.state().devices.find((d) => d.kind === kind)!;
  const target = () => device('heatpump').report.target;

  it('answers with the same moment and saving as the screen', async () => {
    await on('mist', 17.5);
    const { advice } = app.engine.state().plan, washer = advice.find((a) => a.id === 'washer')!;
    expect(ask('kan de was nu aan?').say).toBe(`Liever ${sayTime(washer.bestAt!, app.engine.now())}. De was kost nu ${sayEuro(washer.costNow)}, en dan ${sayEuro(washer.costBest)}.`);
    expect(ask('wat moet ik vandaag doen').say).toMatch(/^Stroom is nu duur, tot .* Wacht met .* Dat scheelt ongeveer /);
    await on('gewoon', 8.5);
    expect(ask('kan de was nu aan?').say).toMatch(/^Ja, dat kan\. .* scheelt maar 15 cent\.$/);
  });
  it('never sends the dryer into the night', async () => {
    for (const hour of [9, 17.5, 21]) {
      await on('mist', hour);
      const start = localHour(app.engine.state().plan.advice.find((a) => a.id === 'dryer')!.bestAt!);
      expect(start).toBeGreaterThanOrEqual(7);
      expect(start).toBeLessThanOrEqual(21);
    }
  });
  it('refuses what is unsafe', async () => {
    await on('mist', 17.5);
    for (const s of ['zet de boiler uit', 'zet de airfryer aan', 'doe de computer uit', 'zet de zonnepanelen uit', 'zet de verwarming uit', 'zet de verwarming aan', 'vaatwasser uit']) expect(ask(s), s).toMatchObject({ orders: [], heating: null });
    expect(ask('zet de boiler uit').say).toContain('legionella');
  });
  it('shifts the heating only after a yes to that question, every time again', async () => {
    for (const day of ['gewoon', 'mist']) for (const s of ['zuinig', 'zo zuinig mogelijk', 'hou het goedkoop vandaag']) {
      await on(day, day === 'mist' ? 17.5 : 8.5);
      const offer = ask(s);
      expect(offer.say, s).toMatch(/Mag het .* een halve graad (warmer|koeler).*\?$/);
      expect(offer.heating).toBe(app.engine.state().heating!.id);
      expect(app.engine.state().heating!.answer).toBeNull();
      // a yes to nothing, a refusal and an old question leave everything as it is
      for (const [reply, previous] of [['ja', {}], ['nee', {}], ['ja', { heating: 'oud' }]] as const) { ask(reply, previous); expect(app.engine.state().heating?.answer ?? null).toBeNull(); }
      expect(ask('waarom', offer)).toMatchObject({ heating: offer.heating, say: expect.stringContaining('naar schatting') });
      expect(ask('ja doe maar', offer).consent).toBe(true);
      expect(app.engine.state().heating).toMatchObject({ id: offer.heating, answer: 'yes' });
      expect(ask('nee', offer).say).toContain('blijft zoals hij is');
      expect(app.engine.state().heating).toMatchObject({ id: offer.heating, answer: null });
      expect(target()).toBe(19.5);
    }
  });
  it('never asks about more than half a degree, and other questions ask nothing', async () => {
    await on('mist', 17.5);
    for (const s of ['wat moet ik vandaag doen', 'wat is handig om in te stellen', 'kan de was nu aan', 'comfort', 'op dure dagen altijd zo zuinig mogelijk']) expect(ask(s).heating, s).toBeNull();
    expect(ask('zo zuinig mogelijk').say).not.toContain('een graad');
  });
  it('always starts the dishwasher when someone asks', async () => {
    await on('mist', 17.5);
    const r = ask('zet de vaatwasser aan');
    expect(r.say).toMatch(/^Goed, ik zet de vaatwasser aan\. .*goedkoper\.$/);
    expect(device('dishwasher').report.activity).toBe('running');
    expect(app.engine.state().plan.tips.some((t) => t.id === 'dishwasher')).toBe(false);
    expect(ask('zet de vaatwasser aan').say).toBe('De vaatwasser draait al.');
    // a moment that WattF cannot keep must not become now
    await on('mist', 17.5);
    for (const s of ['zet de vaatwasser vanavond aan', 'zet de vaatwasser aan om tien uur']) expect(ask(s), s).toMatchObject({ orders: [], say: expect.stringContaining('tijdstip') });
    expect(ask('zet de vaatwasser over 20 minuten aan').orders).toMatchObject([{ delay: 20 }]);
    expect(device('dishwasher').report.activity).toBe('on');
  });
  it('switches imitated lamps, by the name on the screen too', async () => {
    await on('mist', 17.5);
    app.engine.settings.update({ roomNames: { 'kamer-0': 'Robin' } });
    const lit = () => device('lights').report.rooms!.filter((r) => r.on).map((r) => r.name);
    expect(lit()).toEqual(['Kamer A', 'Kamer B', 'Woonkamer', 'Tuin']);
    ask('doe het licht in Robin uit');
    expect(lit()).toEqual(['Kamer B', 'Woonkamer', 'Tuin']);
    ask('alle lichten uit');
    expect(lit()).toEqual([]);
    expect(ask('staat er nog licht aan').say).toContain('Alle lampen zijn uit');
    app.engine.settings.update({ roomNames: {} });
    // nothing was sent to the devices themselves
    expect(app.fake!.requests.filter((r) => r.device === 'hue').every((r) => r.method === 'GET')).toBe(true);
    await on('mist', 17.5);
    expect(lit()).toHaveLength(4);
  });
  it('never takes one lamp or an unknown room for the whole house', async () => {
    await on('mist', 17.5);
    for (const s of ['zet het licht in de garage uit', 'licht op zolder uit', 'zet de bedlamp uit', 'doe het licht hier uit', 'alle lampen boven uit']) expect(ask(s), s).toMatchObject({ orders: [], say: expect.stringContaining('Welke kamer') });
    expect(ask('doe de woonkamer uit').orders.map((x) => x.room)).toEqual(['kamer-2']);
  });
  it('only talks where there is something real', async () => {
    await on('mist', 17.5);
    const state = app.engine.state();
    for (const s of ['alle lichten uit', 'zet de vaatwasser aan', 'tv aan']) expect(answer(s, state, [], false), s).toMatchObject({ orders: [], say: expect.stringContaining('Ik kan nog geen apparaten bedienen') });
  });
  it('says honestly that it does not know a sentence about balance', async () => {
    await on('mist', 17.5);
    for (const s of ['Zorg voor balans in huis', 'zet alles op balans', 'hou het een beetje in evenwicht']) expect(ask(s), s).toMatchObject({ orders: [], heating: null, say: expect.stringContaining('Die zin ken ik niet') });
  });
  it('keeps every answer short enough to follow by ear', async () => {
    const questions = ['alle lichten uit', 'zuinig', 'zo zuinig mogelijk', 'comfort', 'op dure dagen altijd zo zuinig mogelijk', 'zet de vaatwasser aan', 'wat moet ik vandaag doen', 'hoe zien de voorspellingen eruit', 'hoe wordt het morgen', 'wat is handig om in te stellen', 'wat kost het nu', 'wat kost het vandaag', 'kan de was nu aan', 'wanneer kan ik drogen', 'kan de boiler nu aan', 'wat staat er aan', 'onzin', 'waarom'];
    for (const day of ['gewoon', 'mist', 'zon']) for (const hour of [0, 6, 9, 13, 17.5, 22]) for (const s of questions) {
      if (s === questions[0]) await on(day, hour);
      const { say } = ask(s);
      expect(say.split(' ').length, `${day} ${hour} ${s}: ${say}`).toBeLessThanOrEqual(42);
      expect(say, s).not.toMatch(/undefined|NaN|null|€|−|°|\d,\d/);
    }
  });
  it('tells the tariff, the use and the dearest hour apart', async () => {
    await on('mist', 17.5);
    const state = app.engine.state();
    for (const s of ['wat is het tarief nu', 'hoe hoog is de stroomprijs']) expect(ask(s).say, s).toBe(`Stroom kost nu ${sayEuro(state.plan.ring[0]!.price)} per kilowattuur.`);
    expect(ask('hoeveel verbruiken we nu').say).toMatch(/^Je gebruikt nu ongeveer \d+ watt\.$/);
    expect(ask('hoe laat is stroom het duurst').say).toContain('het duurst');
    expect(ask('kan ik nu douchen').say).toContain('niet mee helpen');
  });
  it('knows its limits', () => {
    const say = (s: string) => understand(s, ROOMS);
    for (const s of ['het is hier donker', 'het is te donker']) expect(say(s), s).toEqual({ intent: 'unsure', reason: 'unknown' });
    expect(say('maak het donker')).toMatchObject({ intent: 'switch', on: false });
    for (const [s, reason] of [['verwijder alles uit mijn agenda', 'other'], ['zet de radio aan', 'other'], ['dim de lampen', 'dimming'], ['doe de lampen feller', 'dimming'], ['doe het licht uit om half tien', 'later'], ['doe vanavond het licht uit', 'later'], ['wat wordt het weer dit weekend', 'far'], ['regent het in barcelona', 'elsewhere']]) expect(say(s!), s).toEqual({ intent: 'unsure', reason });
  });
  it('has an answer without prices and weather', async () => {
    await on(null, null);
    for (const s of ['wat is handig om in te stellen', 'hoe wordt het morgen', 'kan de was nu aan', 'zuinig', 'wat moet ik vandaag doen']) expect(ask(s).say).toBeTruthy();
  });
});
