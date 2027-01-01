// Friends, in the order that helps today: a birthday within two weeks first (the nearest on top), then the best day today,
// then the people added by birthday, who have no daily score, as they came.
export const SOON = 14;
const near = (f) => (f.gift?.bday && f.gift.bday.in <= SOON ? f.gift.bday.in : Infinity);
const score = (f) => (f.today ? f.today.them.s ?? f.today.them.k * 20 - 10 : -1);
export const byToday = (list) => list.map((f, i) => [f, i]).sort(([a, i], [b, j]) => (near(a) === near(b) ? 0 : near(a) - near(b)) || score(b) - score(a) || i - j).map(([f]) => f);
// the one to reach today: whoever's day is going best, if it's a good one; people with the same score take turns, a day each.
// Someone you can tell by name (isKnown) goes before someone without one
export function reachOne(list, dayNo, isKnown = () => true) {
  const all = list.filter((f) => f.pair && f.today?.them.k >= 4), named = all.filter(isKnown), good = named.length ? named : all, max = Math.max(...good.map(score)), top = good.filter((f) => score(f) === max);
  return top[dayNo % top.length] || null;
}
