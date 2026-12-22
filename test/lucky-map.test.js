import { test } from 'node:test';
import assert from 'node:assert/strict';
import { luckyPlaces, cityGuide, placeById, searchPlaces } from '../server/lucky-map.js';

const city = (q) => placeById(searchPlaces(q)[0].id);
test('nobody is sent to a country at war or that governments advise against; people living in one still see their own', () => {
  const risky = ['UA', 'RU', 'IQ', 'SY', 'IR', 'AF', 'PK', 'YE', 'SD', 'LY'];
  for (const home of [city('Istanbul'), city('Warsaw'), city('Dubai'), city('New York')]) for (let a = 0; a < 5; a++) {
    const xi = [a, (a + 1) % 5, (a + 3) % 5], ji = [(a + 2) % 5, (a + 4) % 5], g = cityGuide(home, xi, ji);
    assert.ok(g.live.length, 'there is still a city to recommend');
    for (const p of [...g.live, ...luckyPlaces(home, xi.slice(0, 2), { xi, ji }).bands.flatMap((b) => b.places)]) assert.ok(!risky.includes(p.cc), `${home.n} → ${p.n}`);
  }
  assert.ok(luckyPlaces(city('Moscow'), [0, 1]).bands.some((b) => b.places.some((p) => p.cc === 'RU')));
});
