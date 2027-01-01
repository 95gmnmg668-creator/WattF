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
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { group } from './group.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`operates the Daikin with a tap on a ${name}, once someone turned that on`, async ({ page }) => {
    test.setTimeout(90_000);
    const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), daikin = await startDaikin(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
    fileTokens(join(dir, 'tokens.json')).set('onecta', daikinToken());
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, boiler: daikin.options, aircos: [{ gateway: 'ab-12', name: 'Zolder' }, { gateway: 'cd-34', name: 'Logeerkamer' }] });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to }).click(), open = (device: RegExp) => page.locator('.list').getByRole('button', { name: device }).click();
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${what}-${name}.png` }); };
    try {
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      await go('Apparaten');
      await open(/^Boiler/);
      await expect(page.getByText('Zet het aan bij Instellingen')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('button', { name: 'Hoger' })).toHaveCount(0);
      await go('Instellingen');
      await group(page, 'Airco');
      const choice = page.getByRole('group', { name: 'Daikin bedienen' });
      await choice.getByRole('button', { name: 'Aan' }).click();
      await choice.scrollIntoViewIfNeeded();
      await shot('instelling');
      await go('Apparaten');

      await open(/^Boiler/);
      const lower = page.getByRole('button', { name: 'Lager' });
      await lower.click();
      await lower.click();
      await expect(lower).toBeDisabled();
      await expect(page.getByText('vanwege legionella')).toBeVisible();
      await shot('boiler');
      expect(daikin.writes).toEqual([]);
      await page.getByRole('button', { name: 'Laat op 52 °C' }).click();

      await open(/^Verwarming/);
      await page.getByRole('button', { name: 'Hoger' }).click();
      await shot('verwarming');
      await page.getByRole('button', { name: 'Zet op 20,5 °C' }).click();
      await expect(page.locator('.climate [role=status]')).toContainText('Verstuurd');
      expect(daikin.writes.length).toBe(1);
      await expect(page.locator('.detail').getByText('bevestigd door het apparaat')).toBeVisible({ timeout: 25_000 });

      await open(/^Airco Zolder/);
      await expect(page.getByText('Gaat verwarmen als je hem aanzet')).toBeVisible();
      const toggle = page.getByRole('switch', { name: 'Airco Zolder' });
      const before = daikin.writes.length;
      await toggle.click();
      // a second tap in a hurry does nothing
      await toggle.click({ force: true });
      // the switch answers the tap itself, long before Daikin confirms anything
      await expect(toggle).toBeChecked({ timeout: 500 });
      await expect(toggle).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('.climate strong')).toHaveText('Gaat aan');
      await expect(page.locator('.climate [role=status]')).toContainText('Verstuurd');
      await shot('airco-wacht');
      // it never jumps back on the way, also not between two looks at the state
      const back = page.evaluate(() => new Promise<boolean>((done) => {
        const it = document.querySelector('.climate .toggle')!, look = setInterval(() => {
          if (it.getAttribute('aria-checked') === 'true' && it.getAttribute('aria-busy') === 'true') return;
          clearInterval(look);
          setTimeout(() => done(it.getAttribute('aria-checked') !== 'true'), 6000);
        }, 10);
      }));
      expect(await back).toBe(false);
      await expect(page.locator('.climate strong')).toHaveText('Aan');
      expect(daikin.writes.length).toBe(before + 1);
      daikin.onCommand = 403;
      await toggle.click();
      await expect(page.getByRole('alert')).toContainText('Niet gelukt. Daikin weigert dit nu');
      await expect(toggle).toBeChecked();
      daikin.onCommand = 'do';
      await page.getByRole('button', { name: 'Hoger' }).click();
      await shot('airco');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      daikin.airco.up = false;
      await toggle.click();
      await expect(page.getByRole('alert')).toContainText('offline');
      await open(/^Airco Logeerkamer/);
      await expect(page.getByRole('switch')).toHaveCount(0);
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      await daikin.close();
      await home.close();
    }
  });
}
