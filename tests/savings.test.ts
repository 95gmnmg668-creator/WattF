import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Savings } from '../server/savings.ts';
import { startWattf, type Running } from '../server/setup.ts';
import { localHour } from '../shared/time.ts';
import { at } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-'));

describe('what following tips has saved', () => {
  let app: Running;
  const none = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] };
  beforeAll(async () => { app = await startWattf({ dir: folder(), sources: none }); });
  afterAll(() => app.stop());
  const on = async (day: string, hour: number) => { app.engine.show(day, hour); await app.engine.hub.poll(true); return app.engine.state(); };
  const start = () => { app.engine.ask('zet de vaatwasser aan'); return app.engine.state(); };

  it('counts the dishwasher when it starts at the advised moment', async () => {
    await on('gewoon', 3);
    const before = await on('mist', 17.5), tip = before.plan.tips.find((t) => t.id === 'dishwasher')!;
    expect(before.saved!.today).toBe(0);
    await on('mist', localHour(tip.at) + 0.1);
    const after = start();
    expect(after.saved!.today).toBeCloseTo(tip.gain, 1);
    expect(after.saved!.month - before.saved!.month).toBeCloseTo(after.saved!.today, 6);
    // looking again counts nothing twice
    expect(app.engine.state().saved!.today).toBe(after.saved!.today);
  });
  it('counts nothing when it starts right away or at another moment', async () => {
    await on('gewoon', 3);
    const tip = (await on('mist', 17.5)).plan.tips.find((t) => t.id === 'dishwasher')!;
    expect(start().saved!.today).toBe(0);
    await on('gewoon', 3);
    await on('mist', 17.5);
    await on('mist', localHour(tip.at) - 1.5);
    expect(start().saved!.today).toBe(0);
  });
  it('counts nothing for a dishwasher that never had a tip', async () => {
    await on('gewoon', 3);
    await on('mist', 22.5);
    expect(start().saved!.today).toBe(0);
  });
  it('counts the heating only after a yes, and once the hours are over', async () => {
    for (const yes of [true, false]) {
      await on('gewoon', 3);
      const { heating } = await on('mist', 14), end = Math.max(heating!.warm?.end ?? 0, heating!.rest?.end ?? 0);
      if (yes) app.engine.answerHeating(heating!.id, true);
      expect(app.engine.state().saved!.today).toBe(0);
      if (localHour(end) < 15) continue;
      expect((await on('mist', Math.min(23.9, localHour(end) + 0.1))).saved!.today).toBeCloseTo(yes ? heating!.gain : 0, 6);
    }
  });
  it('gives the imagined household a month that follows the prices', async () => {
    const { month, since } = (await on('gewoon', 8.5)).saved!;
    expect(month).toBeGreaterThan(0);
    expect(month).toBeLessThan(10);
    expect(since).toBeLessThan(app.engine.now());
    app.engine.settings.update({ contract: 'fixed' });
    expect(app.engine.state().saved!.month).toBe(0);
    app.engine.settings.update({ contract: 'anwb' });
    expect(app.engine.ask('wat heb ik bespaard').say).toMatch(/^Vandaag heb je nog niets bespaard\. Deze maand is het ongeveer /);
  });
  it('keeps amounts after a restart', () => {
    const dir = folder(), first = new Savings(dir, at(0));
    first.add({ at: at(5), id: 'dishwasher', amount: 0.25 });
    const again = new Savings(dir, at(30));
    expect(again.since).toBe(at(0));
    expect(again.between(at(0), at(24))).toBe(0.25);
    expect(again.between(at(6), at(24))).toBe(0);
  });
});
