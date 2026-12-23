import { describe, expect, it } from 'vitest';
import { coldTip, drying, evaporation, frostTip, laundryTip, leaveTip, sunTip, windowsTip } from '../shared/skytips.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { PriceSlot, WeatherHour } from '../shared/types.ts';

const midnight = startOfDay(Date.UTC(2027, 5, 15, 12)), at = (hour: number) => midnight + hour * HOUR;
/** Two days, light from 7 to 20. */
const sky = (patch: (hour: number) => Partial<WeatherHour> = () => ({})): WeatherHour[] => Array.from({ length: 48 }, (_, i) => {
  const h = i % 24, isDay = h >= 7 && h < 20;
  return { start: at(i), temperature: 18, radiation: isDay ? 450 : 0, wind: 12, code: 1, rain: 0, humidity: 60, isDay, ...patch(i) };
});
const prices = (buy: (hour: number) => number = () => 0.25, known = 48): PriceSlot[] => Array.from({ length: 48 }, (_, i) => ({ start: at(i), end: at(i + 1), market: 0, buy: buy(i), sell: 0.05, known: i < known }));
const flat = () => ({ use: 0.4, sun: 0 }), dryer = { kwh: 1.8, hours: 2 }, washer = { kwh: 0.9, hours: 2 };

describe('laundry outside', () => {
  const tip = (now: number, weather = sky(), price = prices()) => laundryTip({ end: at(12), sure: false }, dryer, at(now), weather, price, flat);

  it('dries within hours on a mild sunny day', () => {
    const dry = drying(sky(), at(12))!;
    expect((dry.ready - at(12)) / HOUR).toBeGreaterThan(1);
    expect((dry.ready - at(12)) / HOUR).toBeLessThan(5);
    expect(dry).toMatchObject({ until: at(20), dark: true });
  });

  it('dries faster in wind and dry air, and hardly in cold damp air', () => {
    const [w] = sky(), rate = (patch: Partial<WeatherHour>) => evaporation({ ...w!, radiation: 0, ...patch })!;
    expect(rate({ wind: 30 })).toBeGreaterThan(rate({ wind: 5 }));
    expect(rate({ humidity: 40 })).toBeGreaterThan(rate({ humidity: 80 }));
    expect(rate({ humidity: 100 })).toBe(0);
    // far too slow for one day of light
    expect(rate({ temperature: 4, humidity: 88 }) * 8).toBeLessThan(0.5);
  });

  it('says so when the machine is done, and quietly before that', () => {
    expect(tip(12.1)).toMatchObject({ id: 'laundry', urgent: false });
    expect(tip(12.1)!.text).toMatch(/waarschijnlijk klaar.*naar schatting.*tot het donker is.*€0,45/);
    expect(tip(11)!.text).toContain('rond 12:00 klaar');
  });

  it('says nothing when it would not dry', () => {
    expect(tip(12, sky((h) => ({ temperature: 4, humidity: 90, radiation: h > 9 && h < 16 ? 60 : 0, isDay: h > 8 && h < 17 })))).toBeNull();
    expect(tip(12, sky((h) => (h === 13 ? { code: 61, rain: 0.6 } : {})))).toBeNull();
    expect(tip(12, sky(() => ({ code: 45 })))).toBeNull();
    expect(tip(12, sky(() => ({ wind: 55 })))).toBeNull();
    expect(tip(12, sky(() => ({ humidity: undefined })))).toBeNull();
    expect(tip(19)).toBeNull();
  });

  it('names the hour when rain comes after it is dry', () => {
    expect(tip(12, sky((h) => (h === 18 ? { code: 61, rain: 0.6 } : {})))!.text).toContain('tot 18:00 buiten');
  });

  it('needs to save ten cents', () => expect(tip(12, sky(), prices(() => 0.05))).toBeNull());
});

describe('sun tomorrow', () => {
  const sunny = sky((i) => ({ radiation: i >= 35 && i < 39 ? 500 : 100 })), cheap = (i: number) => (i >= 35 && i < 43 ? 0.1 : 0.3);
  it('advises to wait with the laundry', () => {
    expect(sunTip([washer, dryer], at(18), sunny, prices(cheap), flat)!.text).toMatch(/tussen 11 en 15 uur.*€0,54 goedkoper/);
  });
  it('says nothing without tomorrow’s prices, without much sun, or when it saves little', () => {
    expect(sunTip([washer], at(18), sunny, prices(cheap, 24), flat)).toBeNull();
    expect(sunTip([washer], at(18), sky(() => ({ radiation: 200 })), prices(cheap), flat)).toBeNull();
    expect(sunTip([washer], at(18), sunny, prices(), flat)).toBeNull();
    expect(sunTip([washer], at(9), sunny, prices(cheap), flat)).toBeNull();
  });
});

describe('cold tomorrow', () => {
  const heating = (t: number) => (16 - t) * 0.085, turn = (today: number, next: number) => sky((i) => ({ temperature: i < 24 ? today : next }));
  it('gives the extra cost as an estimate', () => {
    const tip = coldTip(heating, at(18), turn(8, 2), prices())!;
    expect(tip.text).toMatch(/6 graden kouder.*naar schatting €3,06 meer/);
  });
  it('says nothing about a small drop, or when it stays mild', () => {
    expect(coldTip(heating, at(18), turn(5, 3), prices())).toBeNull();
    expect(coldTip(heating, at(18), turn(20, 12), prices())).toBeNull();
    expect(coldTip(heating, at(9), turn(8, 2), prices())).toBeNull();
  });
});

describe('windows and leaving', () => {
  it('warns three hours ahead of wind, thunder or heavy rain', () => {
    const storm = sky((i) => (i >= 20 ? { wind: 80 } : {}));
    expect(windowsTip(at(16), storm)).toBeNull();
    expect(windowsTip(at(18), storm)).toMatchObject({ urgent: true, text: 'Om 20:00 wordt veel wind verwacht. Staat er iets los buiten, zet het dan vast.' });
    expect(windowsTip(at(20.5), storm)!.text).toContain('Er is nu kans op veel wind.');
    expect(windowsTip(at(18), sky((i) => (i === 19 ? { code: 65, rain: 7 } : {})))!.text).toBe('Om 19:00 wordt harde regen verwacht.');
    expect(windowsTip(at(18), sky(() => ({ code: 61, rain: 1 })))).toBeNull();
  });
  it('looks at the way to an appointment', () => {
    const rain = sky(() => ({ code: 61, rain: 1 }));
    expect(leaveTip(at(14.5), at(13), rain)).toMatchObject({ id: 'leave', urgent: false });
    expect(leaveTip(at(14.5), at(13), sky(() => ({ sight: 100, code: 45 })))).toMatchObject({ id: 'leave', urgent: true });
    expect(leaveTip(at(14.5), at(13), sky())).toBeNull();
    expect(leaveTip(undefined, at(13), rain)).toBeNull();
  });
});

describe('autumn and winter', () => {
  it('mentions the tap outside before the first cold night only', () => {
    const freeze = (from: number) => sky((i) => ({ temperature: i >= from ? -4 : 3 }));
    expect(frostTip(at(18), freeze(26))).toMatchObject({ id: 'frost', text: expect.stringContaining('−4 graden') });
    expect(frostTip(at(18), freeze(2))).toBeNull();
    expect(frostTip(at(9), freeze(26))).toBeNull();
    expect(frostTip(at(18), sky(() => ({ temperature: -1 })))).toBeNull();
  });
  it('thinks of leaves when it pours in autumn', () => {
    const now = Date.UTC(2027, 10, 9, 13), pours = [{ ...sky()[0]!, start: now, code: 65, rain: 7 }];
    expect(windowsTip(now, pours)!.text).toContain('blad');
    expect(windowsTip(at(0), [{ ...pours[0]!, start: at(0) }])!.text).not.toContain('blad');
  });
});
