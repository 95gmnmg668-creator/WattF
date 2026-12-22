import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWattf, type Running } from '../server/setup.ts';
import type { Reply } from '../shared/voice/answer.ts';
import { parseMeaning, question } from '../shared/voice/meaning.ts';
import { outlook } from '../shared/voice/outlook.ts';
import { sayAbout, sayDegrees, sayEuro, sayTime } from '../shared/voice/speak.ts';
import { clean, understand } from '../shared/voice/understand.ts';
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

describe('a meaning chosen by a language model', () => {
  it('is only accepted in the known forms', () => {
    for (const bad of [null, 'switch', {}, { intent: 'unknown' }, { intent: 'yes' }, { intent: 'level', level: 'max' }, { intent: 'switch', on: false, kinds: ['oven'] }, { intent: 'switch', on: false, kinds: ['lights'], rooms: ['Zolder'] }, { intent: 'switch', kinds: ['lights'] }]) expect(parseMeaning(bad, ROOMS)).toBeNull();
    expect(parseMeaning({ intent: 'forecast', day: 'tomorrow', about: 'price' }, ROOMS)).toEqual({ intent: 'forecast', day: 'tomorrow', about: 'price' });
  });
  it('gets the sentence as quoted text', () => { expect(question('zeg "hoi"\nnu', ROOMS)).toContain('"zeg \\"hoi\\"\\nnu"'); });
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
  const on = async (day: string | null, hour: number | null) => { Object.assign(app.engine.demo!, { day, hour }); await app.engine.hub.poll(true); };
  const ask = (s: string, previous: Reply | null = null, control = false) => app.engine.ask(s, { previous, control });

  it('names what to wait with, until when and what it saves', async () => {
    await on('mist', 17.5);
    expect(ask('Wat moet ik vandaag doen om zuinig te leven?').say).toBe('Stroom is nu duur, tot vannacht om twaalf uur. Wacht met de droger en de was tot morgenochtend tien uur. Dat scheelt 2 euro 30.');
    expect(ask('zet de vaatwasser aan').say).toBe('Liever vannacht om twaalf uur. De vaatwasser kost nu 1 euro 10, en dan 27 cent.');
  });
  it('does not make a fuss about a few cents', async () => {
    await on('gewoon', 8.5);
    expect(ask('kan de was nu aan?').say).toMatch(/^Ja, dat kan\. .* scheelt maar 15 cent\.$/);
  });
  it('never sends the dryer into the night', async () => {
    for (const hour of [9, 17.5, 21]) {
      await on('mist', hour);
      const dryer = app.engine.state().plan.advice.find((a) => a.id === 'dryer')!, start = new Date(dryer.bestAt!).getUTCHours() + 2;
      expect(start % 24).toBeGreaterThanOrEqual(7);
      expect(start % 24).toBeLessThanOrEqual(21);
    }
  });
  it('refuses what is unsafe', async () => {
    await on('mist', 17.5);
    for (const s of ['zet de boiler uit', 'zet de airfryer aan', 'doe de computer uit', 'zet de zonnepanelen uit']) expect(ask(s, null, true)).toMatchObject({ steps: [], asks: false });
  });
  it('is honest that it cannot control anything yet', async () => {
    expect(ask('alle lichten uit').say).toContain('Ik kan nog geen apparaten bedienen');
    const offer = ask('wat is handig om in te stellen');
    expect(offer.asks).toBe(false);
    expect(offer.say).not.toContain('Zal ik');
  });
  it('asks before a vague wish changes anything, and then says who does what', async () => {
    const offer = ask('zorg dat het een beetje zuinig is', null, true);
    expect(offer).toMatchObject({ asks: true });
    expect(offer.say).toContain('koeler');
    const done = ask('ja doe maar', offer, true);
    expect(done.say).toContain('de boiler');
    expect(done.say).toMatch(/[Dd]roger.* zet je zelf aan/);
    expect(ask('waarom', offer, true).say).toContain('per kilowattuur');
    expect(ask('nee', offer, true).steps).toEqual([]);
  });
  it('keeps every answer short enough to follow by ear', async () => {
    const questions = ['alle lichten uit', 'zuinig', 'zo zuinig mogelijk', 'comfort', 'op dure dagen altijd zo zuinig mogelijk', 'zet de vaatwasser aan', 'wat moet ik vandaag doen', 'hoe zien de voorspellingen eruit', 'hoe wordt het morgen', 'wat is handig om in te stellen', 'wat kost het nu', 'wat kost het vandaag', 'kan de was nu aan', 'wanneer kan ik drogen', 'wat staat er aan', 'onzin', 'waarom'];
    for (const day of ['gewoon', 'mist', 'zon']) for (const hour of [0, 6, 9, 13, 17.5, 22]) {
      await on(day, hour);
      for (const s of questions) {
        const { say } = ask(s, null, true);
        expect(say.split(' ').length, `${day} ${hour} ${s}: ${say}`).toBeLessThanOrEqual(36);
        expect(say, s).not.toMatch(/undefined|NaN|null|€|−|°|\d,\d/);
      }
    }
  });
  it('asks back an order that a language model guessed', async () => {
    await on('mist', 17.5);
    const guess = parseMeaning({ intent: 'switch', on: false, kinds: ['lights'], rooms: ['Woonkamer'], except: [] }, ROOMS)!;
    expect(app.engine.ask('in de woonkamer kan de zon wel onder', { guess, control: true })).toMatchObject({ asks: true, say: 'Bedoel je dat ik het licht in Woonkamer uitzet?' });
    // the fixed rules and their refusals always come first
    expect(app.engine.ask('zet de tv nooit uit', { guess, control: true }).steps).toEqual([]);
    expect(app.engine.ask('iets met heet water', { guess: parseMeaning({ intent: 'switch', on: false, kinds: ['boiler'] }, ROOMS), control: true }).say).toContain('legionella');
  });
  it('never takes one lamp or an unknown room for the whole house', async () => {
    await on('mist', 17.5);
    for (const s of ['zet het licht in de garage uit', 'licht op zolder uit', 'zet de bedlamp uit', 'doe het licht hier uit', 'schakel de hoofdlamp uit', 'alle lampen boven uit', 'schakel de lamp uit in de tekenzaal']) expect(app.engine.ask(s, { control: true }), s).toMatchObject({ steps: [], say: expect.stringContaining('Welke kamer') });
    for (const s of ['alle lichten uit', 'doe overal in huis het licht uit', 'alle lampen in het huis uit']) expect(app.engine.ask(s, { control: true }).steps.length, s).toBe(3);
    expect(app.engine.ask('doe de woonkamer uit', { control: true }).steps.map((x) => x.name)).toEqual(['Licht in Woonkamer']);
  });
  it('remembers a favourite level per kind of day, in the trial only', async () => {
    await on('mist', 17.5);
    const kept = app.engine.ask('op dure dagen altijd zo zuinig mogelijk', { control: true });
    expect(kept).toMatchObject({ say: 'Goed, op dure dagen zo zuinig mogelijk. Of het koeler mag, vraag ik elke keer.', remember: { peak: 'streng' } });
    expect(app.engine.ask('wat is handig om in te stellen', { control: true, favourites: kept.remember }).say).toContain('zoals je wilde');
    expect(app.engine.ask('wat is handig om in te stellen', { control: true, favourites: { sun: 'streng' } }).say).not.toContain('zoals je wilde');
    const app2 = app.engine.ask('voortaan altijd zuinig');
    expect(app2.say).toContain('nog niet onthouden'); expect(app2.remember).toBeUndefined();
  });
  it('moves the boiler on every level and mentions the button on the dishwasher', async () => {
    await on('mist', 17.5);
    for (const s of ['comfort', 'zo zuinig mogelijk', 'doe zuinig aan']) expect(app.engine.ask(s, { control: true }).steps.map((x) => x.kind), s).toContain('boiler');
    const plan = app.engine.ask('doe zuinig aan', { control: true });
    expect(app.engine.ask('ja', { control: true, previous: plan }).say).toContain('Start op afstand');
  });
  it('plans hot water and warmth together in the imitated home', async () => {
    await on('mist', 17.5);
    const plan = app.engine.ask('zuinig graag', { control: true }).steps, pump = plan.find((s) => s.kind === 'heatpump')!, boiler = plan.find((s) => s.kind === 'boiler')!;
    expect(pump.gain).toBeGreaterThan(0); expect(boiler.gain).toBeGreaterThan(0);
    // the tank is still nearly full, so moving it is worth far less than a whole run
    expect(boiler.gain!).toBeLessThan(1);
    expect(app.engine.ask('comfort', { control: true }).steps.some((s) => s.kind === 'heatpump')).toBe(false);
  });
  it('says honestly that it does not know a sentence about balance', async () => {
    await on('mist', 17.5);
    const guess = parseMeaning({ intent: 'level', level: 'zuinig' }, ROOMS);
    for (const s of ['Zorg voor balans in huis', 'zet alles op balans', 'hou het een beetje in evenwicht']) {
      expect(understand(s, ROOMS), s).toEqual({ intent: 'unsure', reason: 'unfamiliar' });
      expect(app.engine.ask(s, { control: true, guess }), s).toMatchObject({ steps: [], asks: false, say: expect.stringContaining('Die zin ken ik niet') });
    }
    expect(parseMeaning({ intent: 'level', level: 'balans' }, ROOMS)).toBeNull();
  });
  it('shifts the heating only after a yes, and says so every time', async () => {
    const favourites = { peak: 'streng', sun: 'streng', plain: 'streng' } as const;
    let seen = 0;
    for (const day of ['gewoon', 'mist', 'zon']) for (const hour of [0, 6, 9, 13, 17.5, 22]) {
      await on(day, hour);
      for (const s of ['zuinig', 'zo zuinig mogelijk', 'wat is handig om in te stellen', 'wat moet ik vandaag doen', 'op dure dagen altijd zuinig']) for (const context of [{}, { favourites }]) {
        const r = app.engine.ask(s, { control: true, ...context });
        if (!r.steps.some((x) => x.kind === 'heatpump')) continue;
        seen++;
        expect(r.asks, `${day} ${hour} ${s}`).toBe(true);
        expect(r.say, `${day} ${hour} ${s}`).toMatch(/koeler|warmer/);
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
  it('always starts the dishwasher when someone asks', async () => {
    await on('mist', 17.5);
    const r = app.engine.ask('zet de vaatwasser aan', { control: true });
    expect(r).toMatchObject({ asks: false, steps: [{ kind: 'dishwasher', at: null }] });
    expect(r.say).toMatch(/^Goed, ik zet de vaatwasser aan\. .*goedkoper\.$/);
  });
  it('does not call a moment at night sunny', async () => {
    await on('zon', 13);
    expect(app.engine.ask('wat is handig om in te stellen', { control: true }).steps.filter((s) => s.at != null && [22, 23, 0, 1, 2].includes(new Date(s.at).getUTCHours()))).toEqual([]);
  });
  it('knows its limits', () => {
    const say = (s: string) => understand(s, ROOMS);
    // darkness is a complaint, not an order
    for (const s of ['het is hier donker', 'het is te donker']) expect(say(s), s).toEqual({ intent: 'unsure', reason: 'unknown' });
    expect(say('maak het donker')).toMatchObject({ intent: 'switch', on: false });
    for (const [s, reason] of [['verwijder alles uit mijn agenda', 'other'], ['zet de radio aan', 'other'], ['dim de lampen', 'dimming'], ['doe de lampen feller', 'dimming'], ['doe het licht uit om half tien', 'later'], ['doe vanavond het licht uit', 'later'], ['wat wordt het weer dit weekend', 'far'], ['regent het in barcelona', 'elsewhere']]) expect(say(s!), s).toEqual({ intent: 'unsure', reason });
  });
  it('has an answer without prices and weather', async () => {
    await on(null, null);
    for (const s of ['wat is handig om in te stellen', 'hoe wordt het morgen', 'kan de was nu aan', 'zuinig', 'wat moet ik vandaag doen']) expect(ask(s).say).toBeTruthy();
  });
});
