import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';
import { group } from './group.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`shows the calendar that an iPhone sends, and how old it is, on a ${name}`, async ({ page }) => {
    const home = await startFakeHome(() => houseAt(13, { temperature: 7, sun: 0 })), midnight = startOfDay(Date.now());
    let clock = midnight + 13 * HOUR;
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 240, (i) => ({ temperature: 7, cover: 1, code: 61, rain: 1.5, isDay: i % 24 > 8 && i % 24 < 17 }))
    };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources, clock: () => clock });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '0.0.0.0', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/agenda-${name}-${what}.png` }); };
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to }).click(), row = page.locator('.row', { hasText: 'Agenda van je iPhone' });
    // another name for this computer, because on localhost WattF asks to do this on the iPhone
    const { port } = server.address() as AddressInfo, base = `http://127.0.0.2:${port}`;
    try {
      await running.engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(base);
      await go('Instellingen');
      await group(page, 'Gezin');
      await row.scrollIntoViewIfNeeded();
      await shot('koppelen');
      await row.getByRole('button', { name: 'Koppel', exact: true }).click();
      const address = await row.getByLabel('Adres voor Opdrachten').inputValue();
      expect(address).toMatch(new RegExp(`^${base}/api/agenda/[\\w-]{32}$`));
      await row.getByRole('button', { name: 'Kopieer' }).click();
      await expect(row.getByRole('button', { name: 'Gekopieerd' })).toBeVisible();
      await row.scrollIntoViewIfNeeded();
      await shot('adres');

      // what Shortcuts on the iPhone would send. The people and appointments do not exist
      const iso = (ms: number) => new Date(ms).toISOString(), send = (titels: string) => fetch(address, { method: 'POST', body: JSON.stringify({ tijden: [midnight + 14.5 * HOUR, startOfDay(midnight, 2) + 14 * HOUR].map(iso).join('\n'), titels }) });
      expect((await send('Kapper Robin\nTandarts Sam')).status).toBe(200);
      await page.reload();
      await go('Instellingen');
      await group(page, 'Gezin');
      await expect(row).toContainText('Vandaag om 13:00 ontvangen. Nog 2 afspraken');
      await row.scrollIntoViewIfNeeded();
      await shot('ontvangen');
      await go('Nu');
      await expect(page.locator('.agenda')).toHaveText('Om 14:30: Kapper Robin.');
      await expect(page.getByText('Onderweg naar je afspraak van 14:30 wordt regen verwacht.')).toBeVisible();
      await shot('nu');

      // two days later without a new list
      clock = startOfDay(midnight, 2) + 13 * HOUR;
      await page.reload();
      await expect(page.locator('.agenda')).toContainText(/Om 14:00: Tandarts Sam\.\s*Agenda van \S+dag$/);
      await shot('oud');

      clock = startOfDay(midnight, 8) + 9 * HOUR;
      await page.reload();
      await expect(page.locator('.agenda')).toContainText(/^Je agenda is sinds .* niet bijgewerkt\.$/);
      await shot('verlopen');

      await go('Instellingen');
      await group(page, 'Gezin');
      await row.getByRole('button', { name: 'Ontkoppel' }).click();
      await row.getByRole('button', { name: 'Zeker weten?' }).click();
      await expect(row.getByRole('button', { name: 'Koppel', exact: true })).toBeVisible();
      expect((await send('Kapper Robin\nTandarts Sam')).status).toBe(403);
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      await home.close();
    }
  });
}
