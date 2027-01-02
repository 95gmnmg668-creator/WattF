import { describe, expect, it } from 'vitest';
import { holidayAt } from '../shared/holidays.ts';

const at = (local: string, zone = '+01:00') => holidayAt(Date.parse(`${local}${zone}`));

describe('the feast that the drawing is decorated for', () => {
  // arrivals: 12 November 2022, 18 November 2023, 14 November 2026, 13 November 2027
  it.each(['2022-11-12', '2023-11-18', '2026-11-14', '2027-11-13'])('Sinterklaas arrives on %s', (day) => {
    expect(at(`${day}T00:00:00`)).toBe('sinterklaas');
    expect(holidayAt(Date.parse(`${day}T00:00:00+01:00`) - 1)).toBeNull();
  });
  it('goes from Sinterklaas to Christmas at midnight, and ends after Epiphany', () => {
    expect(at('2027-12-05T23:59:59')).toBe('sinterklaas');
    expect(at('2027-12-06T00:00:00')).toBe('kerst');
    expect(at('2027-01-06T23:59:59')).toBe('kerst');
    expect(at('2027-01-07T00:00:00')).toBeNull();
  });
  it.each([['2027-03-26', '2027-03-29', '+01:00', '+02:00'], ['2028-04-14', '2028-04-17', '+02:00', '+02:00'], ['2038-04-23', '2038-04-26', '+02:00', '+02:00']])('Easter lasts from %s to %s', (friday, monday, from, to) => {
    expect(at(`${friday}T00:00:00`, from)).toBe('pasen');
    expect(holidayAt(Date.parse(`${friday}T00:00:00${from}`) - 1)).toBeNull();
    expect(at(`${monday}T23:59:59`, to)).toBe('pasen');
    expect(holidayAt(Date.parse(`${monday}T23:59:59${to}`) + 1000)).toBeNull();
  });
  it('leaves the rest of the year alone', () => expect(at('2027-07-14T12:00:00', '+02:00')).toBeNull());
});
