import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';
import { group } from './group.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['small', 960, 600], ['phone', 390, 844]] as const) {
  test(`gives a point to whoever put the bin outside, on a ${name}`, async ({ page }) => {
    const home = await startFakeHome(() => houseAt(19, { temperature: 7, sun: 0 })), midnight = startOfDay(Date.now()), clock = midnight + 19 * HOUR;
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 240, (i) => ({ temperature: 7, isDay: i % 24 > 8 && i % 24 < 17 }))
    };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources, clock: () => clock });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/punten-${name}-${what}.png` }); };
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to }).click(), credits = page.locator('.credits');
    const inside = async () => { const b = (await page.locator('.agenda').boundingBox())!; expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width); };
    const bin = async () => {
      running.engine.bins.replace(`${localDate(startOfDay(midnight, 1) + HOUR)} GFT`, clock);
      running.engine.bins.putOut('2000-01-01');
      await page.reload();
      await page.getByRole('button', { name: 'Staat buiten' }).click();
      await expect(page.locator('.bin')).toHaveCount(0);
    };
    try {
      await running.engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      await expect(page.locator('.dial')).toBeVisible();
      // without names there is nobody to give a point
      await expect(page.locator('.cup')).toHaveCount(0);
      await bin();
      await credits.getByRole('button', { name: 'Ik wil de credits' }).click();
      await expect(credits).toContainText('Vul de namen in bij Instellingen, Gezin.');
      await go('Instellingen');
      await group(page, 'Gezin');
      const people = ['Robin', 'Sam', 'Kim', 'Charlie'];
      for (const [i, who] of people.entries()) {
        await page.getByLabel(`Naam ${i + 1} van het huishouden`).fill(who);
        await page.getByLabel(`Naam ${i + 1} van het huishouden`).press('Enter');
        await expect(page.getByLabel(`Naam ${i + 2} van het huishouden`)).toBeVisible();
      }
      await shot('namen');
      await go('Nu');
      await bin();
      await inside();
      await shot('compliment');
      await credits.getByRole('button', { name: 'Ik wil de credits' }).click();
      await expect(credits.getByRole('button')).toHaveText(people);
      await inside();
      await shot('wie');
      await credits.getByRole('button', { name: 'Robin' }).click();
      await expect(credits).toContainText('Punt voor Robin.Nog 4 punten en je bent klikomaster.');
      // the wrong one: back to the names
      await credits.getByRole('button', { name: 'Toch niet' }).click();
      await credits.getByRole('button', { name: 'Kim' }).click();
      await expect(credits).toContainText('Punt voor Kim.Nog 4 punten en je bent klikomaster.');
      await expect(page.locator('.cheer')).toHaveCount(0);
      await inside();
      await shot('punt');

      // who put it out brings it in too
      const day = localDate(startOfDay(midnight, 1) + HOUR), kim = running.engine.points.status(people, clock).recent[0]!;
      expect(kim).toMatchObject({ name: 'Kim', chore: 'bin', day, bonus: false });
      running.engine.points.give('Kim', 'back', clock, day);
      await page.reload();
      await page.getByRole('button', { name: 'Punten' }).click();
      await expect(page.locator('.given li').first()).toContainText('Kim, kliko binnen19:00, met bonuspunt');
      await expect(page.locator('.score li').first()).toHaveText('Kim3');
      running.engine.points.take(kim.id + 1);

      // one more than the master
      for (let i = 0; i < 5; i++) running.engine.points.give('Robin', 'bin', clock - 8 * 24 * HOUR);
      for (let i = 0; i < 4; i++) running.engine.points.give('Kim', 'bin', clock - 8 * 24 * HOUR);
      await bin();
      await credits.getByRole('button', { name: 'Ik wil de credits' }).click();
      await credits.getByRole('button', { name: 'Kim' }).click();
      await expect(credits).toContainText('Kim, jij bent de nieuwe klikomaster.Robin is verslagen en mag in schaamte de aftocht blazen.');
      await expect(page.locator('.cheer')).toHaveCount(1);
      await inside();
      await page.waitForTimeout(600);
      // the first time that Kim beats someone, everything else makes room
      await expect(page.locator('.honour')).toHaveText('Kimis de nieuwe klikomaster');
      await expect(page.locator('.cup')).toBeHidden();
      const honour = (await page.locator('.honour p').boundingBox())!;
      expect(honour.x).toBeGreaterThanOrEqual(0);
      expect(honour.x + honour.width).toBeLessThanOrEqual(width);
      await shot('onthaal');
      await credits.getByRole('button', { name: 'Toch niet' }).click();
      await expect(page.locator('.cheer')).toHaveCount(0);
      await expect(page.locator('.cup')).toBeVisible();
      await credits.getByRole('button', { name: 'Kim' }).click();
      running.engine.points.give('Kim', 'dishes', clock - 2 * HOUR);
      running.engine.points.give('Sam', 'dishes', clock - HOUR);

      await page.reload();
      await page.getByRole('button', { name: 'Punten' }).click();
      const panel = page.getByRole('region', { name: 'Punten' });
      await expect(panel.locator('.score li')).toHaveText(['Kim3', 'Sam1', 'Robin0', 'Charlie0']);
      await expect(panel).toContainText('Kim is de klikomaster6 punten met de kliko. Robin heeft nog maar 1 punt achterstand.');
      expect(await panel.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
      await shot('stand');
      await panel.getByRole('button', { name: 'Haal punt van Kim weg, kliko buiten' }).first().click();
      await expect(panel.locator('.score li').first()).toHaveText('Kim2');
      await expect(panel).toContainText('Robin is de klikomaster');
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      await home.close();
    }
  });
}
