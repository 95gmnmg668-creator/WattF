import { describe, expect, it } from 'vitest';
import { findPlace } from '../server/towns.ts';
import { nameTowns, PLACES, searchTowns, type Town } from '../shared/places.ts';
import towns from '../shared/towns.json' with { type: 'json' };

const names = Object.keys(towns);
const town = (name: string, province: string, municipality: string, lat = 52, lon = 5): Town => ({ name, province, municipality, lat, lon });

describe('towns', () => {
  it('knows every town, inside the Netherlands', () => {
    expect(names.length).toBeGreaterThan(2400);
    for (const name of names) {
      const { lat, lon } = findPlace(name)!;
      expect(lat > 50.7 && lat < 53.6 && lon > 3.3 && lon < 7.3, name).toBe(true);
    }
  });
  it('still knows the names that were on the short list', () => {
    for (const name of Object.keys(PLACES)) expect(names).toContain(name);
  });
  it('tells towns with the same name apart', () => {
    expect(Object.keys(nameTowns([town('Dorp', 'Drenthe', 'A'), town('Dorp', 'Limburg', 'B'), town('Dorp', 'Limburg', 'C'), town('Stad', 'Limburg', 'C')]))).toEqual(['Dorp (Drenthe)', 'Dorp (B)', 'Dorp (C)', 'Stad']);
    // the large one keeps its plain name
    expect(Object.keys(nameTowns([town('Zwolle', 'Gelderland', 'Oost Gelre'), town('Zwolle', 'Overijssel', 'Zwolle', 52.52, 6.12)]))).toEqual(['Zwolle (Gelderland)', 'Zwolle']);
  });
  it('finds a town however it is typed', () => {
    expect(searchTowns(names, 'hoorn', 6)[0]).toBe('Hoorn');
    expect(searchTowns(names, 'AMST', 6)[0]).toBe('Amsterdam');
    expect(searchTowns(names, 's gravenzande', 6)).toEqual(["'s-Gravenzande"]);
    expect(searchTowns(names, '’s-Hertogenbosch', 6)[0]).toBe('Den Bosch');
    expect(searchTowns(names, 'berg', 6)).toHaveLength(6);
    expect(searchTowns(names, '  ', 6)).toEqual([]);
    expect(searchTowns(names, 'qqq', 6)).toEqual([]);
  });
});
