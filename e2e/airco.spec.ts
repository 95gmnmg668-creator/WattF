import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens } from '../server/tokens.ts';
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { group } from './group.ts';

test.use({ deviceScaleFactor: 2 });

type Daikin = Awaited<ReturnType<typeof startDaikin>>;
interface Tools { daikin: Daikin; go: (to: string) => Promise<void>; sent: () => unknown[]; shot: (what: string) => Promise<void>; fits: (what: string) => Promise<void> }

/** A home with one air conditioner that can be reached, on this screen. */
async function home(page: Page, [name, width, height]: readonly [string, number, number], airco: Partial<Daikin['airco']>, run: (tools: Tools) => Promise<void>) {
  const house = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), daikin = await startDaikin(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  fileTokens(join(dir, 'tokens.json')).set('onecta', daikinToken());
  Object.assign(daikin.airco, airco);
  const running = await startMeter((house.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, boiler: daikin.options, aircos: [{ gateway: 'ab-12', name: 'Woonkamer' }] });
  running.engine.settings.update({ operateDaikin: true });
  const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to, exact: true }).click(), sent = () => daikin.writes.map((w) => w.body.value);
  const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lucht-${name}-${what}.png` }); };
  const fits = async (what: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator(what).evaluateAll((all) => all.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth || b.scrollWidth > b.clientWidth + 1; }).map((b) => `${b.textContent} ${b.getBoundingClientRect().width}`))).toEqual([]);
  };
  try {
    await page.setViewportSize({ width, height });
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    await run({ daikin, go, sent, shot, fits });
  } finally {
    server.closeAllConnections();
    server.close();
    await running.stop();
    await daikin.close();
    await house.close();
  }
}

for (const size of [['wall', 1340, 800], ['phone', 390, 844]] as const) {
  const [name] = size;
  test(`lets the air conditioner only blow, and clean the air, on a ${name}`, async ({ page }) => {
    test.setTimeout(150_000);
    await home(page, size, {}, async ({ go, sent, shot, fits }) => {
      await go('Apparaten');
      await page.locator('.list').getByRole('button', { name: /^Airco Woonkamer/ }).click({ timeout: 15_000 });
      const climate = page.locator('.climate'), modes = climate.getByRole('group', { name: 'Stand' }), fan = climate.getByRole('group', { name: 'Ventilator' }), cleans = climate.getByRole('switch', { name: 'Luchtzuivering' }), done = () => expect(climate.getByRole('status')).toHaveCount(0, { timeout: 25_000 });
      await expect(climate.getByText('Werkt alleen als de airco aanstaat')).toBeVisible();
      await expect(cleans).toBeDisabled();
      await expect(fan).toHaveCount(0);
      await shot('uit');
      await modes.getByRole('button', { name: 'Ventileren' }).click();
      await expect(climate.locator('strong')).toHaveText('Gaat aan');
      await expect(climate.getByText('Gaat ventileren')).toBeVisible();
      await done();
      expect(sent()).toEqual(['fanOnly', 'on']);
      await expect(modes.getByRole('button', { name: 'Ventileren' })).toHaveAttribute('aria-pressed', 'true');
      // blowing has no temperature
      await expect(climate.getByRole('button', { name: 'Hoger' })).toHaveCount(0);
      await fan.getByRole('button', { name: '3' }).click();
      await expect(fan.getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
      await done();
      expect(sent().slice(2)).toEqual(['fixed', 3]);
      await cleans.click();
      await expect(cleans).toBeChecked({ timeout: 500 });
      await done();
      await expect(cleans).toBeChecked();
      expect(sent().slice(4)).toEqual(['on']);
      await expect(page.getByText(/^Luchtzuivering aan om/)).toBeVisible();
      await shot('apparaat');
      await fits('.climate button');

      await go('Nu');
      if (name === 'phone') await page.getByRole('button', { name: 'Snel bedienen' }).click();
      const row = page.getByRole('group', { name: 'Snel bedienen' }), airco = row.getByRole('switch', { name: /^Airco Woonkamer/ }), more = row.getByRole('group', { name: 'Stand van Airco Woonkamer' });
      await expect(airco).toContainText('lucht');
      await airco.hover();
      await page.mouse.down();
      await page.waitForTimeout(700);
      await page.mouse.up();
      await expect(more.getByRole('button', { name: 'Ventileren' })).toHaveAttribute('aria-pressed', 'true');
      await expect(more.getByRole('switch', { name: 'Luchtzuivering' })).toBeChecked();
      await shot('snelmenu');
      await fits('.shortcuts .more button');
      await more.getByRole('button', { name: 'Stil' }).click();
      await expect(more.getByRole('button', { name: 'Stil' })).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
      await expect(airco).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      await more.getByRole('switch', { name: 'Luchtzuivering' }).click();
      await expect(more.getByRole('switch', { name: 'Luchtzuivering' })).not.toBeChecked({ timeout: 500 });
      await expect(airco).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      expect(sent().slice(5)).toEqual(['quiet', 'off']);
      await more.getByRole('button', { name: 'Verwarmen' }).click();
      await expect(airco).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      expect(sent().slice(7)).toEqual(['heating']);
      await go('Instellingen');
      await group(page, 'Airco');
      await page.getByRole('group', { name: 'Airco aanzetten' }).getByRole('button', { name: 'Ventileren' }).click();
      await expect(page.getByText('Hij gaat altijd ventileren.')).toBeVisible();
      await page.getByRole('group', { name: 'Airco aanzetten' }).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await shot('instellingen');
    });
  });

  test(`turns the air conditioner off while it only blows, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await home(page, size, { on: true, mode: 'fanOnly', streamer: 'on' }, async ({ daikin, go, sent, shot, fits }) => {
      if (name === 'phone') await page.getByRole('button', { name: 'Snel bedienen' }).click();
      const row = page.getByRole('group', { name: 'Snel bedienen' }), airco = row.getByRole('switch', { name: /^Airco Woonkamer/ }), more = row.getByRole('group', { name: 'Stand van Airco Woonkamer' });
      const press = async () => { await airco.hover(); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); }, off = more.getByRole('button', { name: 'Uit', exact: true });
      await expect(airco).toContainText('lucht', { timeout: 15_000 });
      await press();
      await shot('snelmenu-uit');
      await fits('.shortcuts .more button');
      await off.click();
      await expect(more).toHaveCount(0);
      await expect(airco).not.toBeChecked({ timeout: 500 });
      await expect(airco).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      expect(sent()).toEqual(['off']);
      await press();
      await expect(off).toHaveCount(0);
      await more.getByRole('button', { name: 'Ventileren' }).click();
      await expect(airco).toBeChecked({ timeout: 500 });
      // turning off does not wait until Daikin confirms what was asked before
      await expect(airco).not.toHaveAttribute('aria-disabled', 'true', { timeout: 8000 });
      await expect(airco).toHaveAttribute('aria-busy', 'true');
      await airco.click();
      await expect(airco).not.toBeChecked({ timeout: 500 });
      await expect(airco).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      await expect(airco).not.toBeChecked();
      expect(sent()).toEqual(['off', 'on', 'off']);
      // the same on its own page
      await go('Apparaten');
      await page.locator('.list').getByRole('button', { name: /^Airco Woonkamer/ }).click();
      await page.locator('.climate').getByRole('group', { name: 'Stand' }).getByRole('button', { name: 'Ventileren' }).click();
      const toggle = page.getByRole('switch', { name: 'Airco Woonkamer' });
      await expect(toggle).toBeChecked({ timeout: 500 });
      await expect(toggle).not.toHaveAttribute('aria-disabled', 'true', { timeout: 8000 });
      await expect(toggle).toHaveAttribute('aria-busy', 'true');
      await toggle.click();
      await expect(toggle).not.toBeChecked({ timeout: 500 });
      await expect(toggle).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      await expect(toggle).not.toBeChecked();
      expect(sent().slice(3)).toEqual(['on', 'off']);
      expect(daikin.airco.on).toBe(false);
    });
  });
}
