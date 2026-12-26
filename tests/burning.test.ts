import { expect, it } from 'vitest';
import { burning } from '../shared/lights.ts';
import type { Device, Lamp, LampGroup, Room } from '../shared/types.ts';

const room = (id: string, name: string, on: boolean): Room => ({ id, name, on, lamps: on ? 1 : 0, watts: 5, since: null });
const lamp = (id: string, on: boolean): Lamp => ({ id, name: id, on, reachable: true });
const group = (id: string, lamps: string[], more: Partial<LampGroup> = {}): LampGroup => ({ id, name: id, type: 'room', lamps, ...more });
const lights = (report: Device['report'], more: Partial<Device> = {}): Device => ({ id: 'lights', kind: 'lights', name: 'Verlichting', via: '', availability: 'live', simulated: true, seen: 0, problem: null, report, ...more });

it('tells the rooms from the lamps outside by name when WattF may only look', () => {
  expect(burning([lights({ rooms: [room('a', 'Kamer A', true), room('t', 'Tuin', true)] })])).toEqual({ rooms: 1, outside: true });
  expect(burning([lights({ rooms: [room('a', 'Kamer A', true), room('t', 'Tuin', false)] })])).toEqual({ rooms: 1, outside: false });
});

it('believes the kind of room in the Hue app', () => {
  const rooms = [room('a', 'Kamer A', false), room('x', 'Achter', true)];
  expect(burning([lights({ rooms, lamps: [lamp('1', false), lamp('2', true)], groups: [group('a', ['1']), group('x', ['2'], { outside: true })] })])).toEqual({ rooms: 0, outside: true });
});

it('hangs a lamp outside when it is in a zone outside, and in no room as well', () => {
  const zone = group('z', ['2'], { type: 'zone', outside: true });
  const both = (first: boolean) => burning([lights({ rooms: [room('h', 'Hal', true)], lamps: [lamp('1', first), lamp('2', true)], groups: [group('h', ['1', '2']), zone] })]);
  expect(both(false)).toEqual({ rooms: 0, outside: true });
  expect(both(true)).toEqual({ rooms: 1, outside: true });
  expect(burning([lights({ rooms: [], lamps: [lamp('2', true)], groups: [zone] })])).toEqual({ rooms: 0, outside: true });
});

it('counts a room where only a plug is on, and nothing when the lamps do not answer', () => {
  expect(burning([lights({ rooms: [room('a', 'Kamer A', true)], lamps: [], groups: [] })])).toEqual({ rooms: 1, outside: false });
  expect(burning([lights({ rooms: [room('t', 'Tuin', true)] }, { availability: 'offline' })])).toEqual({ rooms: 0, outside: false });
});
