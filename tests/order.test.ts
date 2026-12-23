import { describe, expect, it } from 'vitest';
import { arrange, moved, split } from '../shared/order.ts';

const ids = (order: string[], ...shown: string[]) => arrange(shown.map((id) => ({ id })), order).map((d) => d.id);

describe('the order of the devices', () => {
  it('follows what someone chose, with new devices last', () => {
    expect(ids([], 'a', 'b', 'c')).toEqual(['a', 'b', 'c']);
    expect(ids(['c', 'a'], 'a', 'b', 'c', 'd')).toEqual(['c', 'a', 'b', 'd']);
    expect(ids(['weg', 'b'], 'a', 'b')).toEqual(['b', 'a']);
  });
  it('moves a device up, down and to both ends', () => {
    const shown = ['a', 'b', 'c', 'd'];
    expect(moved([], shown, 'c', 0)).toEqual(['c', 'a', 'b', 'd']);
    expect(moved([], shown, 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moved([], shown, 'a', 3)).toEqual(['b', 'c', 'd', 'a']);
    expect(moved([], ['a'], 'a', 0)).toEqual(['a']);
  });
  it('keeps the place of a device that is away for a while', () => {
    const order = moved(['a', 'weg', 'b', 'c'], ['a', 'b', 'c'], 'c', 0);
    expect(order).toEqual(['c', 'a', 'weg', 'b']);
    expect(ids(order, 'a', 'b', 'c', 'weg')).toEqual(['c', 'a', 'weg', 'b']);
  });
  it('sets apart what can only be looked at', () => {
    const all = [{ id: 'meter' }, { id: 'tv', control: { last: null } }, { id: 'zon' }];
    expect(split(all)).toEqual({ operate: [all[1]], look: [all[0], all[2]] });
  });
});
