import { describe, expect, it } from 'vitest';
import { reminders, sentence } from '../shared/agenda.ts';
import { at } from './helpers.ts';

const names = ['Robin', 'Sam'], say = (title: string) => sentence({ start: at(14.5), title }, names);

describe('the family calendar', () => {
  it('speaks to the person in the title', () => {
    for (const title of ['Kapper Robin', 'robin kapper', 'Robin: naar de kapper']) expect(say(title)).toBe('Robin, je moet om 14:30 naar de kapper.');
  });
  it('repeats the title when it does not know who, or where to', () => {
    expect(say('Kapper')).toBe('Om 14:30: Kapper.');
    expect(say('Robin oma ophalen')).toBe('Om 14:30: Robin oma ophalen.');
    expect(say('Robin en Sam tandarts')).toBe('Om 14:30: Robin en Sam tandarts.');
  });
  it('shows an appointment from two hours before until it starts, the first one on top', () => {
    const list = [{ start: at(16), title: 'Yoga Sam' }, { start: at(14.5), title: 'Kapper Robin' }], shown = (hour: number) => reminders(list, names, at(hour)).map((r) => r.start);
    expect(shown(12)).toEqual([]);
    expect(shown(12.5)).toEqual([at(14.5)]);
    expect(shown(14.25)).toEqual([at(14.5), at(16)]);
    expect(shown(14.5)).toEqual([at(16)]);
  });
});
