import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens } from '../server/tokens.ts';
import { startBridge } from '../tests/bridge.ts';
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { startMachine } from '../tests/machine.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`operates the lamps, the dishwasher and the air conditioner with round buttons on a ${name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), bridge = await startBridge(), daikin = await startDaikin(), machine = await startMachine(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
    bridge.lamps.push({ id: 'd', name: 'Lamp D', on: true, status: 'connected', room: 'Keuken', archetype: 'sultan_bulb' });
    bridge.zones = [{ name: 'Beneden', kind: 'downstairs', lamps: ['a', 'b', 'd'] }];
    const tokens = fileTokens(join(dir, 'tokens.json'));
    tokens.set('onecta', daikinToken());
    tokens.set('homeconnect', { access: 'a', refresh: 'r', expires: Date.now() + 86_400_000 });
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, {
      dir, bridge: { host: bridge.host, key: 'sleutel' }, boiler: daikin.options, aircos: [{ gateway: 'ab-12', name: 'Woonkamer' }, { gateway: 'cd-34', name: 'Zolder' }], dishwasher: { clientId: 'voorbeeld', base: machine.base, button: true }
    });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to, exact: true }).click(), row = page.getByRole('group', { name: 'Snel bedienen' }), said = page.locator('.shortcuts').getByRole('status');
    // on a phone the circles wait behind three dots
    const unfold = async () => { if (name === 'phone') await page.getByRole('button', { name: 'Snel bedienen' }).click({ timeout: 15_000 }); };
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rondjes-${name}-${what}.png` }); };
    try {
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      if (name === 'phone') { await expect(page.getByRole('button', { name: 'Snel bedienen' })).toBeVisible({ timeout: 15_000 }); await expect(row).toHaveCount(0); await shot('dicht'); }
      await unfold();
      await expect(row.getByRole('switch', { name: 'Lampen beneden' })).toBeChecked({ timeout: 15_000 });
      // without the setting for the Daikin there is nothing to operate
      await expect(row.getByRole('button').or(row.getByRole('switch'))).toHaveCount(2);
      await go('Instellingen');
      await page.getByRole('group', { name: 'Daikin bedienen' }).getByRole('button', { name: 'Aan' }).click();
      const choice = page.getByRole('group', { name: 'Knoppen op Nu' });
      const when = (airco: string, pick: string) => choice.getByRole('group', { name: airco }).getByRole('button', { name: pick });
      await expect(when('Airco Woonkamer', 'Altijd')).toHaveAttribute('aria-pressed', 'true');
      await expect(when('Airco Zolder', 'Zomer')).toHaveAttribute('aria-pressed', 'true');
      await choice.scrollIntoViewIfNeeded();
      await shot('instellingen');
      const season = page.getByRole('group', { name: 'Airco aanzetten' });
      await season.getByRole('button', { name: 'Koelen' }).click();
      await go('Nu');
      await unfold();

      const airco = row.getByRole('switch', { name: 'Airco Woonkamer' });
      await expect(airco).not.toBeChecked();
      await airco.click();
      await expect(airco).toBeChecked({ timeout: 500 });
      await expect(airco).toHaveAttribute('aria-busy', 'true');
      await expect(airco).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      await expect(airco).toContainText('koel');
      expect(daikin.writes.map((w) => w.body)).toEqual([{ value: 'cooling' }, { value: 'on' }]);

      // the first tap only asks, and says what is missing
      machine.allowed = false;
      const dishwasher = row.getByRole('button', { name: /vaatwasser/i });
      await dishwasher.click();
      await expect(said).toContainText('Druk op de vaatwasser op Start op afstand.');
      await shot('mist');
      machine.allowed = true;
      await dishwasher.click();
      await expect(said).toContainText('Tik nog eens voor Auto met Extra droog.');
      await shot('vraag');
      expect(machine.writes).toEqual([]);
      // whoever does nothing starts nothing
      await expect(said).toBeEmpty({ timeout: 12_000 });
      await dishwasher.click();
      await expect(said).toContainText('Tik nog eens');
      expect(machine.writes).toEqual([]);
      await page.waitForTimeout(600);
      await dishwasher.click();
      await expect(row.getByRole('button', { name: 'Vaatwasser loopt, open' })).toBeVisible({ timeout: 20_000 });
      expect(machine.writes.length).toBe(1);
      expect(JSON.stringify(machine.writes)).toContain('Program.Auto2');
      expect(JSON.stringify(machine.writes)).toContain('ExtraDry');
      await shot('loopt');
      expect(await row.locator('button').evaluateAll((all) => all.every((b) => { const r = b.getBoundingClientRect(); return r.width >= 48 && r.height >= 48 && r.right <= innerWidth && r.bottom <= innerHeight; }))).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

      await go('Instellingen');
      await when('Airco Zolder', 'Altijd').click();
      await go('Nu');
      await unfold();
      await expect(row.locator('button')).toHaveCount(4);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(row.getByRole('switch', { name: 'Airco Woonkamer' })).toContainText('onder');
      await expect(row.getByRole('switch', { name: 'Airco Zolder' })).toContainText('boven');
      // below the drawing, so nothing stands in front of the house
      if (name === 'phone') expect(await page.evaluate(() => document.querySelector('.circles button')!.getBoundingClientRect().top - document.querySelector('.dial')!.getBoundingClientRect().bottom)).toBeGreaterThan(40);
      await shot('vier');
      await go('Instellingen');
      await choice.getByRole('switch', { name: 'Vaatwasser' }).click();
      await when('Airco Woonkamer', 'Uit').click();
      await when('Airco Zolder', 'Altijd').click();
      await go('Nu');
      await unfold();
      await expect(row.getByRole('switch', { name: 'Airco Zolder' })).toBeVisible();
      await expect(row.getByRole('switch', { name: 'Airco Woonkamer' })).toHaveCount(0);
      await expect(row.getByRole('button', { name: /vaatwasser/i })).toHaveCount(0);
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      bridge.close();
      machine.close();
      await daikin.close();
      await home.close();
    }
  });
}
