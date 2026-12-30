// 今天穿什么：住的城市今天多少度、下不下雨。穿搭怎么配在页面里算（public/us/js/wear.js）。
// 天气用挪威气象局的开放预报（CC BY 4.0，可商用，要署名）。它要求每个请求报上网站，所以用正式网址（PUBLIC_URL）报，本机开发不去问；
// 没有网址或者没问到，就按纬度和月份估一个冷热，不显示度数。只发城市的经纬度，不发任何和用户有关的东西。
import { bigCities, placeById, placeOut } from './lucky-map.js';

const COLD = 9, HOT = 22, TRY_AGAIN = 10 * 60000, HOUR = 3600000;
export const bandOf = (mid) => (mid < COLD ? 'cold' : mid < HOT ? 'cool' : 'hot');
// 这个纬度、这个月大概多少度：够分出冷、凉、热就行
export function guess(lat, month) {
  const a = Math.abs(lat), m = lat < 0 ? (month + 6) % 12 : month; // 南半球差半年，海多，冬夏差得小
  return 27.5 - 0.0085 * a * a - Math.max(0, a - 10) * (lat < 0 ? 0.35 : 0.55) * Math.cos(((m - 1) / 12) * 2 * Math.PI);
}
// 预报里挑出今天白天剩下的几个小时；晚上打开的，看接下来 12 小时
export function summary(series, tz, now = Date.now()) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const at = (ms) => { const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return [`${p.year}-${p.month}-${p.day}`, Number(p.hour)]; };
  const all = series.map((x) => ({ ms: Date.parse(x.time), c: x.data?.instant?.details?.air_temperature, h: x.data?.next_1_hours })).filter((x) => Number.isFinite(x.c) && x.ms > now - HOUR && x.ms < now + 24 * HOUR);
  const day = at(now)[0]; let use = all.filter((x) => { const [d, h] = at(x.ms); return d === day && h >= 7 && h <= 21; });
  if (use.length < 4) use = all.filter((x) => x.ms < now + 12 * HOUR);
  if (!use.length) return null;
  const lo = Math.round(Math.min(...use.map((x) => x.c))), hi = Math.round(Math.max(...use.map((x) => x.c)));
  const mm = use.reduce((n, x) => n + (x.h?.details?.precipitation_amount || 0), 0), rain = mm >= 0.8, sun = use.filter((x) => /^(clearsky|fair|partlycloudy)/.test(x.h?.summary?.symbol_code || '')).length;
  return { band: bandOf((lo + hi) / 2), lo, hi, rain, sky: rain ? 'rain' : sun * 2 >= use.length ? 'sun' : 'cloud' };
}

export function registerWear({ route, db, requireUser, bad, bjDay, tzNow, env }) {
  const site = /^https:\/\/([^/]+)/.exec(env.PUBLIC_URL || '')?.[1], UA = env.WEATHER_UA || (site && `FlowDay/1.0 ${site}`);
  const seen = new Map(); // 一座城市问一次，到它说的过期时间再问
  async function forecast(p) {
    const old = seen.get(p.id), now = Date.now();
    if (old && old.till > now) return old.wait;
    const it = { till: now + TRY_AGAIN, last: old?.last }; seen.set(p.id, it);
    if (seen.size > 5000) seen.delete(seen.keys().next().value);
    it.wait = (async () => {
      try {
        const r = await fetch(`${env.WEATHER_URL || 'https://api.met.no/weatherapi/locationforecast/2.0/compact'}?lat=${p.lat.toFixed(2)}&lon=${p.lng.toFixed(2)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(3500) });
        if (!r.ok) throw new Error('weather ' + r.status);
        it.last = (await r.json()).properties.timeseries.slice(0, 48); it.till = Math.max(Date.parse(r.headers.get('expires') || '') || 0, now + HOUR);
      } catch { /* 没问到：用上一次的，再没有就估 */ }
      return it.last || null;
    })();
    return it.wait;
  }
  route('GET', '/api/wear', async ({ req }) => {
    const u = requireUser(req), day = bjDay(), tz = tzNow(), at = [u.wear_place, u.home_place].map(placeById), city = at[0] || at[1];
    if (city && !u.wear_tz) db.run('UPDATE users SET wear_tz = ? WHERE id = ?', tz, u.id);
    const moved = Boolean(city && u.wear_tz && u.wear_tz !== tz);
    // 没选过城市，或者手机换了时区（去旅行、回家了）：不替他猜，让他选。先列现在这座和常住的，再列当地的大城市
    const cities = [...new Map([...(moved ? at.filter(Boolean).map(placeOut) : []), ...bigCities(tz)].map((p) => [p.id, p])).values()];
    if (!city || moved) return { city: null, moved, cities };
    let w = null;
    if (UA) { const s = await forecast(city); if (s) { try { w = summary(s, tzNow()); } catch { w = null; } } }
    return { cities, city: { n: city.n, zh: city.zh, es: city.es }, real: Boolean(w), ...(w || { band: bandOf(guess(city.lat, Number(day.slice(5, 7)))), rain: false }) };
  });
  // 今天在哪座城市。第一次选的也当作常住的城市，之后换只管穿搭，不动「好运城市」
  route('PUT', '/api/wear/city', async ({ req, body }) => {
    const u = requireUser(req), p = placeById(body.id);
    if (!p) throw bad('没有这个城市');
    db.run('UPDATE users SET wear_place = ?, wear_tz = ?, home_place = COALESCE(home_place, ?) WHERE id = ?', p.id, tzNow(), p.id, u.id);
    return { ok: true };
  });
}
