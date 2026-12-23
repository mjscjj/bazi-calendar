// Shared pieces for Flow Day (US). The backend is the same as the Chinese edition; this file turns its
// structured answers (stems, ten gods, levels, hours) into English using content.json.
import { mid } from './artsize.js';
import { cycleIndex } from './landing.js';
import { t, zh, lang, es, hz } from './i18n.js';
export { t, zh, lang, es, hz };
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const GAN = '甲乙丙丁戊己庚辛壬癸', ZHI = '子丑寅卯辰巳午未申酉戌亥';
export const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
export const WX = { 木: 'Wood', 火: 'Fire', 土: 'Earth', 金: 'Metal', 水: 'Water' };
export const ZHI_EL = ['Water', 'Earth', 'Wood', 'Wood', 'Earth', 'Fire', 'Fire', 'Earth', 'Metal', 'Metal', 'Earth', 'Water'];
export const ANIMAL = 'Rat Ox Tiger Rabbit Dragon Snake Horse Goat Monkey Rooster Dog Pig'.split(' ');
export const STEM_PY = 'Jiǎ Yǐ Bǐng Dīng Wù Jǐ Gēng Xīn Rén Guǐ'.split(' ');
// display words. Element, animal and Yin/Yang names in code are English identifiers (keys into content.json);
// show them through t() — e.g. t(el) — so 中文 reads 木/火/土/金/水.
const words = (s) => s.split(' ');
export const MONTHS = words(zh ? '1月 2月 3月 4月 5月 6月 7月 8月 9月 10月 11月 12月' : es ? 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre' : 'January February March April May June July August September October November December');
export const WEEK = words(zh ? '周日 周一 周二 周三 周四 周五 周六' : es ? 'dom lun mar mié jue vie sáb' : 'Sun Mon Tue Wed Thu Fri Sat');
export const WEEK_LONG = words(zh ? '星期日 星期一 星期二 星期三 星期四 星期五 星期六' : es ? 'domingo lunes martes miércoles jueves viernes sábado' : 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday');
export const WEEK_MIN = zh ? '一二三四五六日'.split('') : es ? 'LMXJVSD'.split('') : 'MTWTFSS'.split(''); // Monday first, like Today's strip
export const LOCALE = { zh: 'zh-CN', 'zh-Hant': 'zh-TW', es: 'es-US' }[lang] || 'en-US'; // for toLocaleString / toLocaleTimeString
// 繁體: the Chinese word lists above are converted once the conversion table has loaded (us.js calls this after loadLang)
export const hzWords = () => { for (const a of [MONTHS, WEEK, WEEK_LONG]) a.forEach((x, i) => { a[i] = hz(x); }); };
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
export const monthTitle = (y, m) => (zh ? `${y}年${m}月` : es ? `${cap(MONTHS[m - 1])} de ${y}` : `${MONTHS[m - 1]} ${y}`);
export const S = { C: null, me: null, guest: null, today: null }; // content, /api/me (signed in), guest (birthday kept on this phone only), last today

// ---------- who is looking: an account, or a guest whose birthday stays on this phone ----------
export const you = () => S.me?.p || S.guest?.p || null;
export const signedIn = () => !!S.me;
const guestBody = (o = {}) => ({ birth: S.guest.birth, ...o });
// the same numbers either way; a guest's are calculated on the spot and not stored
export const data = {
  today: (date) => (S.me ? api('GET', 'today?date=' + date) : api('POST', 'us/guest/today', guestBody({ date }))),
  week: (date) => (S.me ? api('GET', 'week?date=' + date) : api('POST', 'us/guest/week', guestBody({ date }))),
  calendar: (y, m) => (S.me ? api('GET', `calendar?y=${y}&m=${m}&today=${localDay()}`) : api('POST', 'us/guest/calendar', guestBody({ y, m, today: localDay() }))),
  pick: (type, range) => (S.me ? api('POST', 'pick', { type, range, today: localDay() }) : api('POST', 'us/guest/pick', guestBody({ type, range, today: localDay() }))),
};

// ---------- dates ----------
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const t = parse(s); t.setDate(t.getDate() + n); return iso(t); };
export const localDay = (n = 0) => addDays(iso(new Date()), n);
export const ymd = (o) => `${o.y}-${String(o.m).padStart(2, '0')}-${String(o.d).padStart(2, '0')}`;
export function fmt(s, style = 'short') {
  const t = parse(s), m = MONTHS[t.getMonth()];
  if (zh) {
    const md = `${t.getMonth() + 1}月${t.getDate()}日`;
    if (style === 'long') return `${t.getFullYear()}年${md}`;
    if (style === 'full') return `${md} ${WEEK_LONG[t.getDay()]}`;
    if (style === 'md') return md;
    return `${md} ${WEEK[t.getDay()]}`;
  }
  if (es) {
    const d = t.getDate();
    if (style === 'long') return `${d} de ${m} de ${t.getFullYear()}`;
    if (style === 'full') return `${cap(WEEK_LONG[t.getDay()])}, ${d} de ${m}`;
    if (style === 'md') return `${d} ${m.slice(0, 3)}`;
    return `${cap(WEEK[t.getDay()])}, ${d} ${m.slice(0, 3)}`;
  }
  if (style === 'long') return `${m} ${t.getDate()}, ${t.getFullYear()}`;
  if (style === 'full') return `${WEEK_LONG[t.getDay()]}, ${m} ${t.getDate()}`;
  if (style === 'md') return `${m.slice(0, 3)} ${t.getDate()}`;
  return `${WEEK[t.getDay()]}, ${m.slice(0, 3)} ${t.getDate()}`;
}
const clock = (h) => (h % 12 || 12) + (h < 12 ? (es ? ' a. m.' : ' AM') : es ? ' p. m.' : ' PM');
// the 12 two-hour blocks: block 0 is 11 PM – 1 AM
export const hourRange = (i) => { const a = (i * 2 + 23) % 24, b = (a + 2) % 24; if (zh) return hz(`${a}–${b || 24}点`); return (a < 12) === (b < 12) && b !== 0 ? `${a % 12 || 12}–${clock(b)}` : `${clock(a)}–${clock(b)}`; };
export const hourNow = () => Math.floor(((new Date().getHours() + 1) % 24) / 2);

// ---------- signs ----------
export { cycleIndex };
export const pillarOf = (s) => S.C.pillars[cycleIndex(s)];
export const byGz = (gz) => S.C.pillars.find((p) => p.cn === gz);
export const bySlug = (slug) => S.C.pillars.find((p) => p.slug === slug);
export const stemOf = (p) => S.C.stems[p.stem];
export const elOf = (p) => stemOf(p).element;
export const signName = (p) => p.name;
export const aSign = (p) => (lang === 'en' ? `${/^[AEIOU]/.test(signName(p)) ? 'an' : 'a'} ${signName(p)}` : signName(p));
// "Yang Wood Rat"; in Spanish "Rata de Madera Yang"
// yin/yang and element only: the zodiac animal is left out on purpose (one less idea to learn)
const pair = (pol, el) => (zh ? `${t(pol)}${t(el)}` : es ? `${t(el)} ${pol}` : `${pol} ${el}`);
export const fullName = (p) => `${p.cn} · ${pair(stemOf(p).polarity, elOf(p))}`;
export const gzName = (gz) => { const g = GAN.indexOf(gz[0]); return zh ? gz : pair(g % 2 ? 'Yin' : 'Yang', EL[g >> 1]); };
export const art = (p) => mid(p.natureArt); // the 1024-wide copy (artsize.js); share images use full()
export const artOf = (gz) => art(byGz(gz));
export const elStyle = (el) => `--el:${S.C.elements[el].color};--el-tint:${S.C.elements[el].tint}`;
export const level = (k) => S.C.levels[k];
// a day's theme depends on its Ten God and whether the day's element fuels you (xi) or drains you (ji)
// three wordings each, rotated by date so the same day always reads the same (the calendar feed uses the same rule)
export const theme = (ten, tone, date) => { const a = S.C.themes[ten][tone === 'ji' ? 'ji' : 'xi']; return a[date ? cycleIndex(date) % a.length : 0]; };
export const toneOf = (chart, gz) => { const e = GAN.indexOf(gz[0]) >> 1; return chart?.xi?.includes(e) ? 'xi' : chart?.ji?.includes(e) ? 'ji' : 'neutral'; };
// one plain-English role name per relationship (content.json relationshipRoles.short); traditional names live only on How it works
export const tenName = (ten) => S.C.relationshipRoles[ten]?.short || ten;
// the Ten Gods relation of a stem to your day stem (same rule as the server's shishen)
export function shishen(dm, g) {
  const a = GAN.indexOf(dm), b = GAN.indexOf(g), r = ((b >> 1) - (a >> 1) + 5) % 5, same = a % 2 === b % 2;
  return [['比肩', '劫财'], ['食神', '伤官'], ['偏财', '正财'], ['七杀', '正官'], ['偏印', '正印']][r][same ? 0 : 1];
}
export const toneWord = (tone) => (tone === 'xi' ? t('fuels you') : tone === 'ji' ? t('drains you a little') : t('keeps things even'));
export const tenFull = (ten) => tenName(ten);

// One reason from the engine, in English. The engine's own note ("t") stays as the small print.
const SLOT = { 年: 'birth year', 月: 'birth month', 日: 'birth day', 时: 'birth hour' };
const SLOT_ZH = { 年: '年柱', 月: '月柱', 日: '日柱', 时: '时柱' };
export function whyEn(w) {
  if (zh) return hz(whyZh(w));
  const s = w.t || '';
  let m = s.match(/^(日|时)([干支])(.)（(.)）为(.{2})，属(喜用|忌神)/) || s.match(/^(日|时)([干支])(.)·(.{2})/);
  const day = m && m[1] === '日', main = m && m[2] === '干';
  if (m && m.length === 7) {
    const v = { el: t(WX[m[4]]), ten: tenFull(m[5]) };
    const a = day ? (main ? t("Today's main energy is {el} — {ten} for you.", v) : t("Today's underlying energy is {el} — {ten} for you.", v))
      : main ? t("This hour's main energy is {el} — {ten} for you.", v) : t("This hour's underlying energy is {el} — {ten} for you.", v);
    return `${a} ${m[6] === '喜用' ? t('It fuels you.') : t('It drains you a little.')}`;
  }
  if (m) { const v = { ten: tenFull(m[4]) }; return day ? (main ? t("Today's main energy: {ten}.", v) : t("Today's underlying energy: {ten}.", v)) : main ? t("This hour's main energy: {ten}.", v) : t("This hour's underlying energy: {ten}.", v); }
  if (/合日主/.test(s)) return t('Today’s energy pairs with yours — rapport and help come easily.');
  const slot = (s.match(/原局(.)支/) || [])[1], v = slot ? { slot: t(SLOT[slot]) } : null;
  if (/六合|半合|三合/.test(s)) return v ? t('In harmony with your {slot}.', v) : t('In harmony with your chart.');
  if (/冲/.test(s)) return v ? t('Clashes with your {slot} — expect a jolt.', v) : t('Clashes — expect a jolt.');
  if (/刑/.test(s)) return v ? t('Some tension with your {slot}.', v) : t('Some tension.');
  if (/害|破/.test(s)) return v ? t('A little friction with your {slot}.', v) : t('A little friction.');
  if (/贵人/.test(s)) return t('A helper day: support shows up when you ask.');
  if (/黑道/.test(s)) return t('A traditionally quiet hour in the old almanac.');
  if (/黄道/.test(s)) return t('A traditionally lucky hour in the old almanac.');
  return null;
}
// 中文：引擎原话本来就是中文，换成白话
function whyZh(w) {
  const s = w.t || '';
  let m = s.match(/^(日|时)([干支])(.)（(.)）为(.{2})，属(喜用|忌神)/) || s.match(/^(日|时)([干支])(.)·(.{2})/);
  if (m && m.length === 7) return `${m[1] === '日' ? '今天' : '这个时辰'}的${m[2] === '干' ? '主' : '底层'}能量是${m[4]}——对你来说是「${tenFull(m[5])}」。${m[6] === '喜用' ? '它给你加油。' : '它会消耗你一点。'}`;
  if (m) return `${m[1] === '时' ? '这个时辰' : '今天'}的${m[2] === '干' ? '主' : '底层'}能量：${tenFull(m[4])}。`;
  if (/合日主/.test(s)) return '今天的能量和你相合——容易得到理解和帮助。';
  const slot = (s.match(/原局(.)支/) || [])[1];
  const where = slot ? `你的${SLOT_ZH[slot]}` : '你的命盘';
  if (/六合|半合|三合/.test(s)) return `和${where}相合。`;
  if (/冲/.test(s)) return `冲到${where}——可能会有点颠簸。`;
  if (/刑/.test(s)) return `和${where}有些紧张。`;
  if (/害|破/.test(s)) return `和${where}有点摩擦。`;
  if (/贵人/.test(s)) return '贵人日：开口求助，帮手就会出现。';
  if (/黑道/.test(s)) return '老黄历里的黑道时辰，宜安静。';
  if (/黄道/.test(s)) return '老黄历里的黄道时辰，传统上的好时辰。';
  return null;
}
// the best and the weakest waking hours (7 AM – 9 PM) of a day
export const wakeHours = (d) => d.hours.filter((h) => h.i >= 4 && h.i <= 10);
export const bestHour = (d) => wakeHours(d).slice().sort((a, b) => b.score - a.score)[0];
export const worstHour = (d) => wakeHours(d).slice().sort((a, b) => a.score - b.score)[0];
// where a day sits in its week: "Best day this week", "3rd best this week", "Toughest day this week"
export function weekRank(days, date) {
  const sorted = days.slice().sort((a, b) => b.day.score - a.day.score), i = sorted.findIndex((x) => x.date === date);
  if (i < 0) return '';
  if (i === 0) return t('Best day this week');
  if (i === sorted.length - 1) return t('Toughest day this week');
  return zh ? hz(`本周第 ${i + 1} 好`) : lang === 'en' ? `${['', '2nd', '3rd', '4th', '5th', '6th'][i]} best this week` : t('No. {n} this week', { n: i + 1 });
}
export const whyList = (why, n = 6) => why.map((w) => ({ v: w.v, en: whyEn(w), t: w.t })).filter((x) => x.en).slice(0, n);
// lucky colors from the engine's pick (an element), in English
export const luckyEl = (outfit) => WX[outfit?.element] || 'Earth';

// ---------- storage, api ----------
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('sixty.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('sixty.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('sixty.' + k); } catch {} },
};
// The server speaks Chinese in its error messages; the common ones get an English line here.
const ERR = [[/没有设密码/, 'This account has no password. Sign in with the button you used before or with an email link, or tap “Forgot your password?” to set one.'], [/邮箱不对/, "That email doesn't match this account."], [/用户名或密码/, 'Wrong email or password.'], [/已经被用了/, 'That email already has an account. Try signing in.'], [/锁定|分钟后再试/, 'Too many wrong passwords. Your account is locked for up to 15 minutes.'], [/密码不对/, "That password isn't right."], [/已被停用/, 'This account has been turned off. Contact us if this is a mistake.'], [/自己的邀请链接/, "This is your own invite link. Send it to a friend!"], [/计划太多/, 'You have a lot of upcoming plans. Delete a few first.'], [/换个问题/, 'Ask a different question: write a new one.'], [/密码至少/, 'Use at least 8 characters for your password.'],
  [/用户名需/, 'Please enter a valid email.'], [/13 岁/, 'Flow Day accounts are for ages 13 and up.'], [/出生日期/, 'Please enter a valid birthday.'], [/城市/, 'Pick a birth place from the list.'], [/太频繁|稍后/, 'Too many tries. Please wait a moment.'],
  [/登录/, 'Please sign in again.'], [/邀请链接已失效|链接已失效/, 'This link has expired.'], [/称呼/, 'Please use a shorter name (12 characters or fewer).'],
  [/连得有点多|提交得有点多|今天.*多了/, "That's a lot for one day — please try again tomorrow."], [/先摇一支签/, 'Draw a lot first.'], [/最多连接/, 'You can connect up to 5 calendars.'], [/链接打不开/, "Couldn't open that link, or it isn't a calendar link."], [/不是日历文件/, "That file isn't a calendar file (.ics)."], [/日历链接/, 'Paste a calendar link that starts with https:// or webcal://.'], [/没有这个日历/, 'That calendar is no longer connected.'], [/日期不对/, 'That date is out of range.']];
// the server works out "today" in your own time zone
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
// Public links with previews for signs and invitations.
export const shareBase = () => location.origin + location.pathname.replace(/(?:us\/)?(?:index\.html)?$/, '');
export const SITE = shareBase().replace(/^https?:\/\//, '').replace(/\/$/, '');
// a public link (sign, invite) that opens in the sharer's language
// a public link that keeps the sharer's language and says it came from a share (utm_content = what was shared)
export const shareLink = (path, content = 'link') => { const q = new URLSearchParams({ utm_source: 'share', utm_content: content }); if (lang !== 'en') q.set('lang', lang); return shareBase() + path + (path.includes('?') ? '&' : '?') + q; };
// opened inside an app's own browser (Instagram, TikTok, Facebook, WeChat…): sharing files and downloads often don't work there
const UA = navigator.userAgent || '';
// All iOS shells, including those that predate StoreKit. Safari keeps web checkout.
export const iosApp = () => window.Capacitor?.getPlatform?.() === 'ios' || !!window.webkit?.messageHandlers?.bridge;
// The iPhone app while in-app purchase is off (the server's APPLE_IAP_ENABLED, e.g. the first App Store release): nothing
// that is for sale is shown or named, so someone who isn't a member sees a free app with no locks. A membership bought
// on the website still opens everything. PLUS_PAGES are the pages that only make sense with a way to become a member; every
// other feature has a part that is free, and the app shows that part.
export const isMember = () => Date.parse(S.me?.access?.memberUntil) > Date.now();
export const plusHidden = () => iosApp() && !S.applePurchases && !isMember();
export const PLUS_PAGES = ['plus', 'name'];
// "Take Photo" in the picture chooser ends an app that never declared the camera. Builds that did say so in their user
// agent (from 1.0.6 build 13); in an older one a floor plan can't be added, so Home Harmony waits for the update.
export const canPickPicture = () => !iosApp() || UA.includes('FlowDayCamera');
// which iPhone app this is: said in its user agent after 1.0.6 (FlowDay/1.0.7); 1.0.6 only says FlowDayCamera, and 1.0.5 nothing
export const shellVersion = () => UA.match(/FlowDay\/(\d+(?:\.\d+)*)/)?.[1] || (UA.includes('FlowDayCamera') ? '1.0.6' : '1.0.5');
export const houseHidden = () => !canPickPicture() && !isMember();
// The membership's mark over a feature's title, and the one way in to membership a free page has: a card at its end that
// says what a member sees here. Neither shows where membership is hidden.
export const sigEyebrow = () => (plusHidden() ? '' : `<p class="eyebrow">✦ ${t('Flow Day Signature')}</p>`);
export const upsell = (line, from) => (isMember() || plusHidden() ? '' : `<a class="card up-card" href="#/plus" data-up="${from}"><span><small>✦ ${t('Flow Day Signature')}</small><b>${line}</b></span><i aria-hidden="true">›</i></a>`);
export const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|MicroMessenger|Line\/|Snapchat|Pinterest|Twitter|; wv\)/.test(UA);
export const IN_APP_NAME = (() => { const m = UA.match(/Instagram|TikTok|musical_ly|FBAN|FBAV|FB_IAB|MicroMessenger|Snapchat|Pinterest|Twitter|Line\//); return m ? ({ musical_ly: 'TikTok', FBAN: 'Facebook', FBAV: 'Facebook', FB_IAB: 'Facebook', MicroMessenger: 'WeChat', Twitter: 'X', 'Line/': 'LINE' })[m[0]] || m[0] : ''; })();
export const ageOf = (date) => { const [y, m, d] = date.split('-').map(Number), n = new Date(); return n.getFullYear() - y - (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d) ? 1 : 0); };
// the server speaks Chinese (the shared backend); Chinese shows it as is, other languages get the English line for it, translated
const apiMessage = (status, data) => (zh ? hz(data?.message && /[一-鿿]/.test(data.message) ? data.message : status >= 500 ? '出了点问题，请再试一次。' : data?.message || '出了点问题。')
  : t(ERR.find(([r]) => r.test(data?.message || ''))?.[1] || (status >= 500 ? 'Something went wrong. Please try again.' : data?.message && !/[一-鿿]/.test(data.message) ? data.message : 'Something went wrong.')));
export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error === 'ai_permission' ? t('Review your AI permissions in Settings.') : data?.error === 'account_changed' ? t('Account changed. Please reload.') : apiMessage(status, data));
    this.status = status; this.code = data?.error; this.data = data;
    if (this.code === 'ai_permission' && S.me?.user.aiPermissions) S.me.user.aiPermissions[data.feature] = false;
  }
}
export async function api(method, path, body) {
  if (method !== 'GET' && !body) body = {}; // the server only takes JSON on writes (sign out, reset link…)
  const headers = { 'X-TZ': TZ, 'X-Lang': lang, ...(body ? { 'Content-Type': 'application/json' } : {}) };
  if (S.me && ['name', 'draws/reading', 'recap/lines', 'chat'].includes(path.split('?')[0])) {
    headers['X-FlowDay-User'] = String(S.me.user.id);
  }
  const auth = path.startsWith('auth/') || path === 'me/ai';
  const controller = auth ? new AbortController() : null;
  const timer = auth && setTimeout(() => controller.abort(), 20000);
  let r, d;
  try {
    r = await fetch('../api/' + path, { method, credentials: 'same-origin', headers, body: body ? JSON.stringify(body) : undefined, signal: controller?.signal });
    d = auth ? await r.json() : await r.json().catch(() => ({}));
  } catch (e) {
    if (!auth) throw e;
    throw Object.assign(new Error(t('Could not connect to Flow Day. Check your connection and try again.')), { code: 'network' });
  } finally { if (timer) clearTimeout(timer); }
  const b = r.headers.get('X-FD-Build'); // which release of the site is answering; the first answer is the one this page came with
  if (b) { S.build ||= b; const n = b === S.build ? null : b; if (n !== (S.newBuild || null)) { S.newBuild = n; dispatchEvent(new Event('flowday:build')); } }
  if (!r.ok) throw new ApiError(r.status, d);
  return d;
}

// ---------- analytics ----------
const anon = () => { let a = store.get('anon'); if (!a) { a = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('anon', a); } return a; };
export const anonId = anon;
// Where this visit came from: the link's utm_source (or src=), utm_content / utm_campaign, and the referring site.
// Sent with every event; the admin Visitors page counts each device by the first source it came with.
const QS = new URLSearchParams(location.search), tag = (v, n = 40) => (v || '').replace(/[^a-z0-9_.-]/gi, '').slice(0, n);
export const SRC = tag(QS.get('utm_source') || QS.get('src'), 32);
const ORIGIN = {
  src: SRC || undefined, content: tag(QS.get('utm_content')) || undefined, campaign: tag(QS.get('utm_campaign')) || undefined,
  ref: (() => { try { const h = document.referrer && new URL(document.referrer).hostname.replace(/^www\./, ''); return h && !/(^|\.)mindflow\.zone$/.test(h) ? h.slice(0, 60) : undefined; } catch { return undefined; } })(),
};
let queue = [], timer;
export function track(name, props = {}) { queue.push({ name, props: { ...props, ...ORIGIN } }); clearTimeout(timer); timer = setTimeout(flush, 1200); }
function flush() {
  if (!queue.length) return;
  const body = JSON.stringify({ anonId: anon(), events: queue.splice(0, 30) });
  if (navigator.sendBeacon) navigator.sendBeacon('../api/events', new Blob([body], { type: 'application/json' }));
  else fetch('../api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
addEventListener('pagehide', flush);

// ---------- feedback ----------
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const buzz = (ms = 12) => { try { navigator.vibrate?.(ms); } catch {} };
export function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400); }
// count a number up (for scores and stats)
export function countUp(el, to, ms = 900) {
  if (!el) return;
  if (reduced()) { el.textContent = to; return; }
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// ---------- sheet ----------
let onSheetClose = null, sheetOpener = null;
export function openSheet(html, cls = '', onClose = null) {
  const prev = onSheetClose; onSheetClose = null; prev?.();
  const s = $('#sheet');
  if (s.hidden) sheetOpener = document.activeElement;
  s.innerHTML = `<div class="panel ${cls}" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`; s.hidden = false;
  document.body.style.overflow = 'hidden';
  s.querySelector('.x')?.addEventListener('click', () => closeSheet());
  onSheetClose = onClose;
  // move focus into the sheet: the first control on a computer; the sheet itself on a phone (no keyboard popping up)
  const panel = s.querySelector('.panel'), first = panel.querySelector('.wcol, input:not([type=checkbox]), textarea, button:not(.x), a[href]');
  if (first && !matchMedia('(pointer: coarse)').matches) first.focus({ preventScroll: true });
  // A control inside a collapsed explanation cannot take focus. Keep Tab inside the dialog.
  if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
  return panel;
}
export function closeSheet() {
  const s = $('#sheet'); if (s.hidden) return;
  s.hidden = true; s.innerHTML = ''; document.body.style.overflow = '';
  const f = onSheetClose; onSheetClose = null; f?.();
  if (sheetOpener && document.contains(sheetOpener)) sheetOpener.focus({ preventScroll: true });
  sheetOpener = null;
}
export function helpButton(id, label, cls = '') {
  return `<button type="button" class="help-link ${cls}" id="${id}" aria-haspopup="dialog">${esc(label)}</button>`;
}
export function openHelp(title, html) {
  const panel = openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 id="helpTitle" class="h2">${esc(title)}</h2>${html}`, 'help-panel');
  panel.setAttribute('aria-labelledby', 'helpTitle');
  return panel;
}
// keep Tab inside an open sheet
addEventListener('keydown', (e) => {
  const s = $('#sheet'); if (e.key !== 'Tab' || s.hidden) return;
  const els = [...s.querySelectorAll('button, a[href], input, textarea, select, summary, [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent);
  if (!els.length) return;
  const i = els.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); els[els.length - 1].focus(); } else if (!e.shiftKey && i === els.length - 1) { e.preventDefault(); els[0].focus(); }
});
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

// ---------- small html helpers ----------
export const loading = (h = 120) => `<div class="skeleton" style="height:${h}px"></div>`;
export const failed = (msg) => `<div class="card"><p class="muted" style="margin:0">${esc(msg)}</p><button class="btn ghost block" style="margin-top:12px" onclick="location.reload()">${t('Try again')}</button></div>`;
export const chipEl = (el, text) => `<span class="chip el" style="${elStyle(el)}"><span class="dot"></span>${esc(text || el)}</span>`;
export function ring(score, size = 64, w = 6) {
  const r = size / 2 - w / 2 - 1, c = 2 * Math.PI * r, f = Math.max(0.04, Math.min(1, score / 100));
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--soft)" stroke-width="${w}"/>
    <circle class="arc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--lv)" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" style="--c:${c}"/></svg><b data-count="${score}" style="font-size:${Math.round(size * 0.4)}px">${score}</b></div>`;
}
// ---------- sound: tiny sounds made on the fly (no audio files); off in Me → Settings ----------
let AC = null;
export const ac = () => (AC = AC || new (window.AudioContext || window.webkitAudioContext)());
export const soundOn = () => store.get('sound') !== 0;
// browsers only allow sound after a tap: unlock the audio on the first touch
addEventListener('pointerdown', () => { try { if (soundOn()) { const a = ac(); if (a.state === 'suspended') a.resume(); } } catch {} }, { passive: true });
function noise(sec, shape) {
  const a = ac(), n = Math.floor(a.sampleRate * sec), buf = a.createBuffer(1, n, a.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * shape(i / n);
  const src = a.createBufferSource(); src.buffer = buf; return src;
}
export function sfx(name) {
  if (!soundOn() || reduced()) return;
  try {
    const a = ac(), out = a.createGain(); out.connect(a.destination);
    if (a.state === 'suspended') a.resume().catch(() => {});
    if (name === 'tear') { // paper ripping: crackly filtered noise
      const s = noise(0.35, (k) => Math.pow(1 - k, 1.6) * (Math.random() < 0.3 ? 1 : 0.35)), f = a.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.7; out.gain.value = 0.45; s.connect(f).connect(out); s.start();
    } else if (name === 'clack') { // two wooden blocks landing
      [0, 0.09].forEach((t, i) => { const s = noise(0.07, (k) => Math.pow(1 - k, 4)), f = a.createBiquadFilter(), g = a.createGain();
        f.type = 'bandpass'; f.frequency.value = 900 + i * 260; f.Q.value = 6; g.gain.value = 0.9; s.connect(f).connect(g).connect(out); s.start(a.currentTime + t); });
    } else if (name === 'rattle') { // bamboo lots knocking about inside the tube: a handful of dry clicks over a hollow knock, never twice the same
      for (let i = 0; i < 6; i++) { const s = noise(0.035, (k) => Math.pow(1 - k, 3)), f = a.createBiquadFilter(), g = a.createGain();
        f.type = 'bandpass'; f.frequency.value = 1700 + Math.random() * 1900; f.Q.value = 5; g.gain.value = 0.3 + Math.random() * 0.35; s.connect(f).connect(g).connect(out); s.start(a.currentTime + i * 0.052 + Math.random() * 0.03); }
      [0, 0.16].forEach((t) => { const s = noise(0.06, (k) => Math.pow(1 - k, 4)), f = a.createBiquadFilter(), g = a.createGain();
        f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 7; g.gain.value = 0.55; s.connect(f).connect(g).connect(out); s.start(a.currentTime + t); });
    } else if (name === 'stamp') { // a seal pressed onto paper: a soft low thump with a papery tail
      const s = noise(0.18, (k) => Math.pow(1 - k, 3)), f = a.createBiquadFilter(), o = a.createOscillator(), g = a.createGain();
      f.type = 'lowpass'; f.frequency.value = 700; out.gain.value = 0.8; s.connect(f).connect(out); s.start();
      o.type = 'sine'; o.frequency.setValueAtTime(140, a.currentTime); o.frequency.exponentialRampToValueAtTime(55, a.currentTime + 0.16);
      g.gain.setValueAtTime(0.5, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.22); o.connect(g).connect(out); o.start(); o.stop(a.currentTime + 0.24);
    } else if (name === 'brush') { // a short dry brush whisper for each character
      const s = noise(0.28, (k) => Math.sin(Math.PI * k) * 0.6), f = a.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 3800; f.Q.value = 0.5; out.gain.value = 0.12; s.connect(f).connect(out); s.start();
    } else if (name === 'chime') { // a soft bell for collecting and readings
      [[880, 0.22], [1320, 0.12], [1760, 0.06]].forEach(([hz, v]) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = hz; o.type = 'sine';
        g.gain.setValueAtTime(v, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 1.2); o.connect(g).connect(out); o.start(); o.stop(a.currentTime + 1.25); });
    }
  } catch {}
}

// Settings → Appearance
export function applyTheme() {
  const t = store.get('theme') || 'auto', dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#111114' : '#F6F5F1');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
