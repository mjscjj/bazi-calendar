// What a month's song is called and the colours it wears, for the song's page (music.js) and the way into it on You (me.js).
// The name is the season, then a line of verse made of the elements in the song: each lucky element is a picture (the first
// form opens the line, the second sits inside it), and the month's own element is a picture of that time of year.
import { S, t } from './core.js';

const EL_KEYS = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
export const elColor = (e) => S.C.elements[EL_KEYS[e]].color;
const SEASONS = () => [t('Deep Winter'), t('First Thaw'), t('Spring Rain'), t('Clear Bright'), t('Early Summer'), t('Long Days'), t('Summer Night'), t('Late Summer'), t('Autumn Wind'), t('Clear Autumn'), t('First Frost'), t('First Snow')];
const SCENE = () => [t('Bamboo'), t('Lantern light'), t('A stone bridge'), t('Distant bells'), t('Running water')];
export const SCENE_IN = () => [t('bamboo'), t('lantern light'), t('a stone bridge'), t('distant bells'), t('running water')];
const WHERE = () => [t('on bare fields'), t('in pine wind'), t('under blossoms'), t('by green hills'), t('in warm sun'), t('among fireflies'), t('on field paths'), t('in golden wind'), t('in jade dew'), t('past far peaks'), t('on a cold river'), t('in thin mist')];
// month is 'YYYY-MM'; r is the song's recipe: { lead, second, third (or null), guest }
export const seasonOf = (month) => SEASONS()[Number(month.slice(5)) - 1], whereOf = (month) => WHERE()[Number(month.slice(5)) - 1];
export const poemOf = (month, r) => (r.third === null
  ? t('{a} and {b} {where}', { a: SCENE()[r.lead], b: SCENE_IN()[r.second], where: whereOf(month) })
  : t('{a}, {b} and {c} {where}', { a: SCENE()[r.lead], b: SCENE_IN()[r.second], c: SCENE_IN()[r.third], where: whereOf(month) }));
// the three colours behind a song: its first two lucky elements, then the month's element
export const songColors = (r) => `--y:${elColor(r.lead)};--s:${elColor(r.second)};--m:${elColor(r.guest)}`;
