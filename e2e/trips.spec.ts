import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startWattf } from '../server/setup.ts';
import type { Picture, Point, View } from '../shared/map.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';
import { group } from './group.ts';

/** An invented country: a lake, a wood, two towns, a motorway and a road of its own. */
function picture({ width: w, height: h }: View): Picture {
  const at = (...points: number[]) => points.map((p, i) => Math.round(p * (i % 2 ? h : w)));
  return {
    ground: { water: [[at(0.4, 1, 0.45, 0.88, 0.6, 0.86, 0.7, 1)]], wood: [[at(0.35, 0.4, 0.5, 0.35, 0.55, 0.5, 0.38, 0.55)]], town: [[at(0, 0.62, 0.14, 0.6, 0.15, 0.85, 0, 0.86)], [at(0.86, 0.35, 1, 0.33, 1, 0.55, 0.88, 0.57)]] },
    ways: { motorway: [at(0, 0.3, 0.2, 0.28, 0.4, 0.15, 0.75, 0.15, 1, 0.3)], main: [at(0.05, 0.75, 0.3, 0.78, 0.5, 0.68, 0.75, 0.66, 0.95, 0.45)], road: [at(0.3, 0.78, 0.25, 0.24), at(0.5, 0.68, 0.55, 0.15), at(0.5, 0.68, 0.48, 1)] },
    names: [{ text: 'Voorbeeldstad', x: Math.round(0.17 * w), y: Math.round(0.9 * h), road: false }, { text: 'Bosdorp', x: Math.round(0.55 * w), y: Math.round(0.8 * h), road: false }]
  };
}

test.use({ deviceScaleFactor: 2, locale: 'nl-NL' });
const WEEK = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`says when someone has to leave, on a ${name}`, async ({ page }) => {
    const midnight = startOfDay(Date.now());
    const minutes = 40;
    let clock = midnight + 5 * HOUR;
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 240, (i) => ({ temperature: 7, isDay: i % 24 > 8 && i % 24 < 17 }))
    };
    const START = { lat: 52.02, lon: 5 }, END = { lat: 52.05, lon: 5.3 };
    const PLACES = ['Kerkstraat 1, Voorbeeldstad', 'Kerkstraat 1, Voorbeelddorp', 'Dorpsplein 2, Voorbeeldstad'];
    const roads = { suggest: async (text: string) => PLACES.filter((p) => p.toLowerCase().startsWith(text.toLowerCase())), find: async (text: string) => (PLACES.includes(text) ? { name: text, ...(text.startsWith('Kerk') ? START : END) } : null), drive: async (_a: unknown, _b: unknown, via: Point[], _key: string, at: number) => ({ at, seconds: minutes * 60, usual: (via.length ? 31 : 28) * 60 }),
      road: async (_a: unknown, _b: unknown, via: Point[]) => ({ usual: (via.length ? 31 : 28) * 60, points: [START, ...(via.length ? via : [{ lat: 52.06, lon: 5.06 }, { lat: 52.08, lon: 5.12 }, { lat: 52.08, lon: 5.22 }]), END] }), picture: async (view: View) => picture(view) };
    const running = await startWattf({ dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources, roads, clock: () => clock, only: { location: { lat: 52, lon: 5 }, solarKwp: 0, devices: [] } });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/vertrek-${name}-${what}.png` }); };
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to }).click(), form = page.getByRole('form', { name: 'Vertrek' });
    const later = async (hour: number) => { clock = midnight + hour * HOUR; await running.engine.trips.tick(clock); };
    // counts the notes instead of playing them
    await page.addInitScript(() => { const w = window as unknown as { rung: number }; w.rung = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (when) { w.rung++; start.call(this, when); }; });
    const rung = () => page.evaluate(() => (window as unknown as { rung: number }).rung);
    const add = async (who: string, time: string) => {
      await page.getByRole('button', { name: 'Voeg toe' }).click();
      const pick = form.getByRole('button', { name: who, exact: true });
      if (who === 'Robin') await form.getByLabel('Wie').fill(who); else { await pick.click(); await expect(pick).toHaveAttribute('aria-pressed', 'true'); }
      const list = form.getByRole('group', { name: 'Gevonden adressen' });
      await form.getByLabel('Waar vertrek je?').fill('kerkstr');
      await expect(list.getByRole('button')).toHaveCount(2);
      if (who === 'Robin') { await form.evaluate((el) => el.scrollIntoView()); await shot('adres'); }
      await list.getByRole('button', { name: 'Voorbeeldstad' }).click();
      await expect(form.getByLabel('Waar vertrek je?')).toHaveValue('Kerkstraat 1, Voorbeeldstad');
      await expect(list).toHaveCount(0);
      // the list leaves when someone goes on, and typing all of it is fine too
      await form.getByLabel('Waar moet je zijn?').fill('dorps');
      await expect(list.getByRole('button')).toHaveCount(1);
      // what comes after the list stays where it is, or a tap beside the list would miss
      const monday = form.getByRole('button', { name: 'maandag' }), before = await monday.boundingBox();
      await monday.focus();
      await expect(list).toHaveCount(0);
      expect(await monday.boundingBox()).toEqual(before);
      await form.getByLabel('Waar moet je zijn?').fill('Dorpsplein 2, Voorbeeldstad');
      const map = form.getByRole('img', { name: 'Kaart met' });
      await expect(map).toHaveAccessibleName('Kaart met de snelste weg, meestal 28 minuten');
      if (who === 'Robin') {
        const size = (await map.boundingBox())!, tap = (x: number, y: number) => map.click({ position: { x: x * size.width, y: y * size.height } });
        await map.scrollIntoViewIfNeeded(); await shot('kaart-snelst');
        const place = await map.boundingBox();
        // beside a road takes the road, and a tap in the middle of nothing says so
        await tap(0.5, 0.71);
        await expect(map).toHaveAccessibleName('Kaart met jouw weg, meestal 31 minuten');
        await expect(form.locator('.via')).toHaveCount(1);
        // the next tap has to land where the finger was
        expect((await map.boundingBox())!.y).toBe(place!.y);
        await shot('kaart-eigen');
        await tap(0.02, 0.02);
        await expect(form.getByText('Hier loopt geen weg')).toBeVisible();
        await tap(0.5, 0.68);
        await expect(map).toHaveAccessibleName('Kaart met de snelste weg, meestal 28 minuten');
        await tap(0.5, 0.71);
        await expect(map).toHaveAccessibleName('Kaart met jouw weg, meestal 31 minuten');
      }
      for (const d of WEEK) await form.getByRole('button', { name: d }).click();
      for (const d of WEEK) await expect(form.getByRole('button', { name: d })).toHaveAttribute('aria-pressed', 'true');
      // the first time counts for every day, until a day gets its own
      await form.locator('input[type=time]').first().fill(time);
      for (const field of await form.locator('input[type=time]').all()) await expect(field).toHaveValue(time);
      // not today, and not Monday: the first field sets the time of every day
      const other = WEEK[(new Date(`${localDate(midnight)}T12:00:00Z`).getUTCDay() + 1) % 7 || 1]!;
      if (who === 'Robin') { await form.getByLabel(other).and(form.locator('input')).fill('09:15'); await expect(form.locator('input[type=time]').first()).toHaveValue(time); }
      if (who === 'Robin') { await form.scrollIntoViewIfNeeded(); await shot('invullen'); }
      await form.getByRole('button', { name: 'Bewaar' }).click();
      await expect(form).toHaveCount(0);
    };
    try {
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      await go('Instellingen');
      await group(page, 'Gezin');
      await page.getByLabel('Sleutel van TomTom').fill('verzonnen-sleutel');
      await page.locator('.row', { hasText: 'Op tijd vertrekken' }).getByRole('button', { name: 'Bewaar' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Sleutel goedgekeurd' })).toBeVisible();
      await add('Robin', '08:30');
      await expect(page.getByText('Sleutel goedgekeurd')).toHaveCount(0);
      // who lives here is only filled in once
      for (const [i, who] of ['Sam', 'Kim'].entries()) {
        await page.getByLabel(`Naam ${i + 1} van het huishouden`).fill(who);
        await page.getByLabel(`Naam ${i + 1} van het huishouden`).press('Enter');
        await expect(page.getByLabel(`Naam ${i + 2} van het huishouden`)).toBeVisible();
      }
      await add('Sam', '08:45');
      // a trip that was saved with another name keeps it
      await page.getByRole('button', { name: 'Wijzig Robin' }).click();
      await expect(form.getByRole('group', { name: 'Wie?' }).getByRole('button')).toHaveText(['Sam', 'Kim', 'Robin']);
      await expect(form.getByRole('button', { name: 'Robin' })).toHaveAttribute('aria-pressed', 'true');
      await form.evaluate((el) => el.scrollIntoView());
      await shot('wie');
      await form.getByRole('button', { name: 'Annuleer' }).click();
      const row = page.locator('.row', { hasText: 'Robin' });
      await expect(row).toContainText(/Er zijn: .*08:30.*om 09:15.*\. Van Kerkstraat 1, Voorbeeldstad naar Dorpsplein 2, Voorbeeldstad, langs je eigen weg, meestal 31 min./);
      await row.scrollIntoViewIfNeeded();
      await shot('ingevuld');

      // once half an hour earlier, and back again
      const once = page.getByRole('form', { name: 'Eén keer een andere tijd' });
      await row.getByRole('button', { name: 'Eén keer een andere tijd' }).click();
      await once.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await shot('eenmalig');
      await once.getByRole('button', { name: '30 min eerder' }).click();
      await expect(row).toContainText(/Vandaag één keer om 0[78]:\d\d\. Er zijn:/);
      await row.scrollIntoViewIfNeeded();
      await shot('eenmalig-klaar');
      await row.getByRole('button', { name: 'Eén keer een andere tijd' }).click();
      await once.getByLabel('Andere tijd').fill('07:10');
      await once.getByRole('button', { name: 'Bewaar' }).click();
      await expect(row).toContainText('Vandaag één keer om 07:10.');
      await row.getByRole('button', { name: 'Eén keer een andere tijd' }).click();
      await once.getByRole('button', { name: 'Gewone tijd' }).click();
      await expect(row).not.toContainText('één keer om');

      // the switch shows by its look whether this screen makes a sound
      const loud = page.getByRole('switch', { name: 'Geluid bij vertrek' });
      const look = () => loud.evaluate((el) => [getComputedStyle(el, '::before').backgroundColor, getComputedStyle(el, '::after').transform].join());
      await loud.scrollIntoViewIfNeeded();
      await expect(loud).toBeChecked();
      const on = await look();
      await shot('geluid-aan');
      await loud.click();
      await expect(loud).not.toBeChecked();
      await expect.poll(look).not.toBe(on);
      await page.waitForTimeout(300);
      await shot('geluid-uit');
      await loud.click();
      await expect(loud).toBeChecked();

      await later(7 + 20 / 60);
      await go('Prijzen');
      await go('Nu');
      const robin = page.locator('.leave', { hasText: 'Robin' }), sam = page.locator('.leave', { hasText: 'Sam' });
      await expect(robin).toContainText('Robin, vertrek vandaag om 07:50.', { timeout: 10_000 });
      await expect(robin).toHaveAttribute('data-crowd', 'busy');
      await shot('vooraf');
      await sam.getByRole('button', { name: 'Vandaag niet' }).click();
      await expect(sam).toHaveCount(0);
      expect(await rung()).toBe(0);

      // the message comes into view by itself, with one sound
      await go('Prijzen');
      await later(7 + 50 / 60);
      await expect(robin).toContainText('Robin, je moet nu weg.', { timeout: 10_000 });
      expect(await rung()).toBe(6);
      await shot('nu');
      const inside = await robin.evaluate((el) => { const a = el.closest('.agenda')!.getBoundingClientRect(), b = el.querySelector('button')!.getBoundingClientRect(); return b.right <= a.right && b.bottom <= a.bottom && a.left >= 0 && a.right <= innerWidth; });
      expect(inside).toBe(true);
      await later(7 + 57 / 60);
      await expect(robin).toContainText('je komt 7 min te laat', { timeout: 10_000 });
      expect(await rung()).toBe(6);
      await shot('laat');
      await robin.getByRole('button', { name: 'Ik ga' }).click();
      await expect(robin).toHaveCount(0);
    } finally {
      server.close(); server.closeAllConnections();
      await running.stop();
    }
  });
}
