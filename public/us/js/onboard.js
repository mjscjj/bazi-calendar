import { portraitIdentity, familyExplorer, wireFamily } from './portraits.js';
// First visit: landing → birthday (on a wheel) → the short "reading your chart" sequence → one reveal screen with
// today for you → use the app as a guest. An account is asked for only when something needs saving.
// Also sign in, password reset, a friend's invite link, and the "add your birthday" step.
import { $, esc, S, api, pillarOf, ageOf, store, track, toast, buzz, reduced, localDay, fmt, byGz, signName, aSign, fullName, stemOf, elOf, art, elStyle, chipEl,
  openSheet, closeSheet, WX, EL, anonId, countUp, data, level, theme, toneOf, bestHour, hourRange, ring, t, zh, lang, IN_APP, IN_APP_NAME , iosApp } from './core.js';
import { dateField, wireDateField, pickTime, pickCity, timeLabel, cityLabel } from './pickers.js';
import { shareSign } from './share.js';
import { landingHtml } from './landing.js';
import { chosen } from './i18n.js';
import { gated, joinCard, wireJoin } from './gate.js';
import { mid } from './artsize.js';

const view = () => $('#view');

// ---------- landing ----------
export function pageLanding() {
  // the server already sent this exact page as the first paint; only draw it when it isn't there (or today differs)
  const today = pillarOf(localDay()), v = view();
  if (lang !== 'en' || v.dataset.ssr !== today.slug) v.innerHTML = landingHtml(S.C, today, t, iosApp() ? null : S.appStore); // the server's first paint is English
  // the strip of 60 paintings carries data-src: the server sends this page as the first paint of every page, and a signed-in
  // person opening Today would otherwise download a row of full-size paintings that are replaced before they are ever seen
  if (iosApp()) $('#ldApp')?.remove(); // the server's first paint carries the App Store link; not inside the app itself
  v.querySelectorAll('.hero img[data-src], .strip img[data-src]').forEach((i) => { i.src = i.dataset.src; i.removeAttribute('data-src'); });
  const f = $('#birthForm'), field = $('#bday'), err = f.querySelector('.err');
  const go = async () => {
    if (!field.dataset.v) { field.click(); return; }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; err.textContent = '';
    try { await startReveal({ date: field.dataset.v }); } catch (x) { err.textContent = x.message; btn.disabled = false; }
  };
  wireDateField(field, () => { buzz(6); go(); }); // picking the date is enough to go on
  f.addEventListener('submit', (e) => { e.preventDefault(); go(); });
}

// ---------- the reading sequence (about 4 seconds; tap to skip) ----------
// Sun's ecliptic longitude (low-precision formula, good to ~0.01°) and Julian Day for noon of the birth date
function sky(date) {
  const ms = Date.parse(date + 'T12:00:00Z'), jd = ms / 864e5 + 2440587.5, n = jd - 2451545;
  const L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * Math.PI / 180;
  const lam = ((L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) % 360 + 360) % 360;
  const SIGNS = 'Aries Taurus Gemini Cancer Leo Virgo Libra Scorpio Sagittarius Capricorn Aquarius Pisces'.split(' ');
  return { jd, lam, west: SIGNS[Math.floor(lam / 30)] };
}
// birth: { date, time?, city?, gender? }; opts.invite: the friend's code when coming from an invite
export async function startReveal(birth, opts = {}) {
  const { card } = await api('POST', 'preview/card', { birth });
  const p = byGz(card.pillar.gz);
  store.set('reveal', { birth, gz: card.pillar.gz, invite: opts.invite || null });
  if (ageOf(birth.date) >= 13) setGuest({ birth, gz: card.pillar.gz, invite: opts.invite || null });
  track('us_reveal', { sign: p.slug, from: opts.invite ? 'invite' : 'home' });
  if (!reduced() && !opts.quick) await theater(birth, card, p);
  if (!opts.stay) location.hash = '#/reveal';
}
// the guest: a birthday kept on this phone; the app works without an account
export function setGuest(g) { store.set('guest', g); S.guest = { ...g, p: byGz(g.gz) }; }
function theater(birth, card, p) {
  return new Promise((done) => {
    const s = sky(birth.date), idx = p.no - 1, C = S.C, born = card.born || {};
    const lines = [
      [t('Julian Day'), s.jd.toFixed(1)],
      [t('Day pillar'), p.cn],
      [t('Sun'), t('{deg}° ecliptic · {sign}', { deg: s.lam.toFixed(1), sign: t(s.west) })],
      [t('Solar term'), born.term ? t(born.days === 1 ? '{term} + {n} day' : '{term} + {n} days', { term: C.seasons[born.term] || born.term, n: born.days }) : '—'],
      [t('Moon'), C.moons[born.moon] || '—'],
      ...(card.basis?.solar ? [[t('Local solar time'), `${card.basis.time} · ${cityLabel(card.basis.city)}`]] : []),
    ];
    const pct = Object.fromEntries((card.force || []).map((f) => [WX[f.el], f.pct]));
    const pts = EL.map((_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; return [150 + 108 * Math.cos(a), 150 + 108 * Math.sin(a)]; });
    const ticks = Array.from({ length: 60 }, (_, i) => { const a = i * 6 * Math.PI / 180, r1 = i % 5 ? 128 : 120; return `<line x1="${150 + r1 * Math.sin(a)}" y1="${150 - r1 * Math.cos(a)}" x2="${150 + 136 * Math.sin(a)}" y2="${150 - 136 * Math.cos(a)}"${i === idx ? ' class="hit"' : ''}/>`; }).join('');
    const el = document.createElement('div');
    el.className = 'theater'; el.setAttribute('role', 'status');
    el.innerHTML = `<button class="skip">${t('Skip')}</button>
      <div class="th-stage">
        <svg class="wheel" viewBox="0 0 300 300"><g class="spin" style="--to:${-(idx * 6) - 720}deg">${ticks}</g><circle cx="150" cy="150" r="142" fill="none" stroke="currentColor" stroke-opacity=".15"/><path d="M150 4 l6 10 h-12z" class="pin"/></svg>
        <svg class="penta" viewBox="0 0 300 300">${pts.map((a, i) => { const b = pts[(i + 1) % 5], c = pts[(i + 2) % 5]; return `<line class="gen" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" style="--d:${i * 0.08}s"/><line class="ctl" x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}" style="--d:${0.4 + i * 0.08}s"/>`; }).join('')}
          ${pts.map((a, i) => `<g class="node" style="--d:${0.1 + i * 0.07}s"><circle cx="${a[0]}" cy="${a[1]}" r="${gated() ? 20 : 10 + (pct[EL[i]] || 0) * 0.5}" fill="${C.elements[EL[i]].color}"/><text x="${a[0]}" y="${a[1] + (i === 0 ? -26 : 34)}">${t(EL[i])}${gated() ? '' : ` ${pct[EL[i]] ?? 0}%`}</text></g>`).join('')}</svg>
        <div class="th-center"><b id="thNum">0</b><span id="thSub">${t('Julian Day')}</span></div>
      </div>
      <p class="th-cap" id="thCap">${t('Finding your day in the 60-day cycle')}</p>
      <div class="th-lines" id="thLines"></div>`;
    document.body.appendChild(el);
    let over = false;
    const finish = () => { if (over) return; over = true; el.classList.add('out'); setTimeout(() => { el.remove(); done(); }, 380); };
    el.addEventListener('click', finish);
    requestAnimationFrame(() => el.classList.add('go'));
    countUp($('#thNum', el), Math.floor(s.jd), 1300);
    const at = (ms, fn) => setTimeout(() => !over && fn(), ms);
    at(1400, () => { buzz(10); $('#thNum', el).textContent = p.cn; $('#thSub', el).textContent = signName(p); });
    at(1700, () => { $('#thCap', el).textContent = t('Reading the sky on the day you were born'); });
    lines.forEach(([k, v], i) => at(1800 + i * 170, () => { $('#thLines', el).insertAdjacentHTML('beforeend', `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`); buzz(4); }));
    at(3000, () => { $('#thCap', el).textContent = t('Balancing your five elements'); el.classList.add('five'); });
    at(4100, finish);
  });
}

// ---------- reveal: your sign, and today for you, on one screen ----------
export function pageReveal() {
  const r = store.get('reveal');
  if (!r) { location.hash = '#/'; return; }
  const p = byGz(r.gz), s = stemOf(p), young = ageOf(r.birth.date) < 13;
  view().innerHTML = `<div class="page revealpage split reveal" style="${elStyle(elOf(p))}">
    <div class="art"><img src="${art(p)}" alt="${esc(p.name)}" width="720" height="720"></div>
    <div class="after">
      <div class="who"><p class="label">${t('Your nature portrait · born {date}', { date: fmt(r.birth.date, 'long') })}</p><h1 class="display">${esc(p.name)}</h1><p class="poetic">${esc(p.focus)}</p></div>
      ${portraitIdentity(p)}<p class="intro">${esc(p.intro)}</p>
      <div class="chips">${chipEl(elOf(p), zh ? t(s.polarity) + t(elOf(p)) : lang === 'es' ? `${t(elOf(p))} ${s.polarity}` : `${s.polarity} ${elOf(p)}`)}${s.traits.map((x) => `<span class="chip">${x}</span>`).join('')}</div>
      ${young ? `<div class="card foryou"><p class="muted" style="margin:0">${t('Flow Day accounts and daily readings are for ages 13 and up. You can still explore all 60 signs.')}</p></div>
        <div class="btns"><a class="btn block" href="#/sixty">${t('See all 60 signs')}</a><button class="btn ghost block" id="shareMine">${t('Share')}</button></div>`
      : `<div class="card foryou" id="forYou">${'<div class="skeleton" style="height:92px"></div>'}</div>
        ${gated() ? `<div id="joinSlot">${dayJoin()}</div>` : ''}<button class="addtime" id="addTime">${r.birth.time ? `<span>${t(r.birth.city ? 'Born at {time} in {city}' : 'Born at {time}', { time: `<b>${timeLabel(r.birth.time)}</b>`, city: `<b>${esc(cityLabel(r.birth.city || ''))}</b>` })}</span><span>${t('Edit')}</span>` : `<span>${t('{b} for a sharper reading — optional', { b: `<b>${t('Add your birth time')}</b>` })}</span><span class="go">›</span>`}</button>
        <div class="btns">${gated() ? `<a class="btn ghost block" href="#/today" id="toToday">${t('Look around first')}</a>` : `<a class="btn block" href="#/today" id="toToday">${t('See my full day')}</a>`}<button class="btn ghost block" id="shareMine">${t('Share')}</button></div>
        ${gated() ? '' : `<p class="hint" style="text-align:center">${t('Already have an account?')} <a href="#/signin">${t('Sign in')}</a></p>`}`}
    </div>${!young && gated() ? '' : familyExplorer(p)}</div>`;
  if (young || !gated()) wireFamily(view(), p);
  $('#shareMine').addEventListener('click', () => shareSign(p));
  if (young) return;
  $('#toToday').addEventListener('click', () => track('us_reveal_today'));
  if (gated()) wireJoin($('#joinSlot'), t('Your best hours, what to do today and your month are ready.'));
  $('#addTime').addEventListener('click', async () => {
    const tm = await pickTime(r.birth.time || null);
    if (tm === null) return;
    const birth = { date: r.birth.date };
    if (tm) { birth.time = tm; const c = await pickCity(r.birth.city || ''); if (c) birth.city = c; }
    try { await startReveal(birth, { quick: true, stay: true, invite: r.invite }); if (!location.hash.startsWith('#/reveal')) return; pageReveal(); toast(tm ? t('Updated with your birth time') : t('Birth time removed')); track('us_reveal_time', { place: !!birth.city }); }
    catch (x) { toast(x.message); }
  });
  forYou(p);
}
// the rest of today, named and kept for a free account (reveal and Today)
export const dayJoin = () => joinCard({ at: location.hash.startsWith('#/reveal') ? 'reveal' : 'today', title: t('There’s more in your day'), items: [
  ['art/luck/clover-full.webp', t('Best hours'), t('Which two hours go your way?')],
  [`art/luck/el-${elOf(S.me?.p || S.guest.p).toLowerCase()}.webp`, t('Do and don’t'), t('What to do, what to skip?')],
  [S.C.energyCups.full.art, t('Your week ahead'), t('Which day is your best?')],
  ['art/luck/lucky-pouch.webp', t('Lucky pouch'), t('Grow your luck, open one')],
] });
async function forYou(p) {
  try {
    const td = await data.today(localDay()), d = td.day, th = theme(d.ssG, td.line?.tone || toneOf(td.chart, d.gz), localDay()), b = bestHour(d), dp = byGz(d.gz);
    if (!$('#forYou')) return;
    $('#forYou').innerHTML = `<p class="label">${t('Today for you · {date}', { date: fmt(localDay(), 'md') })}</p>
      <div class="top2 lv${d.level.k}" style="margin-top:10px">${ring(d.score, 56, 5)}<div><div class="word">${level(d.level.k).word}</div><p>${esc(th.title)}</p></div></div>
      ${gated() ? '' : `<div class="div row-link" style="grid-template-columns:auto 1fr"><img class="thumb round" src="${art(dp)}" alt="" style="width:36px;height:36px"><p class="small" style="margin:0">${t('Today is {sign} day. Best hours for you: {h}', { sign: aSign(dp), h: `<b style="color:var(--ink)">${hourRange(b.i)}</b>` })}</p></div>`}`;
    countUp($('#forYou [data-count]'), d.score, 800);
  } catch (x) { $('#forYou') && ($('#forYou').innerHTML = `<p class="muted" style="margin:0">${esc(x.message)}</p>`); }
}

// ---------- accounts ----------
// Native sign-in needs both the site capability and a plugin in this build.
// Web OAuth and the optional email link stay in the browser.
const G_LOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
const A_LOGO = '<svg width="16" height="18" viewBox="0 0 17 20" aria-hidden="true" fill="currentColor"><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.4-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.8-4.1zM11.6 3c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z"/></svg>';
const F_LOGO = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>';
const M_LOGO = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/></svg>';
const PROVIDERS = { google: [G_LOGO, 'Continue with Google'], apple: [A_LOGO, 'Continue with Apple'], facebook: [F_LOGO, 'Continue with Facebook'], email: [M_LOGO, 'Email me a sign-in link'] };
// New shells expose this plugin before the document loads. Old shells must not start OAuth in a WebView.
const nativeGoogle = () => window.Capacitor?.Plugins?.FlowDayGoogle;
const canUseGoogle = () => typeof nativeGoogle()?.signIn === 'function' || !window.Capacitor?.isNativePlatform?.();
const isNative = () => !!window.Capacitor?.isNativePlatform?.();
const nativeApple = () => S.appleNative && window.Capacitor?.Plugins?.FlowDayApple;
const canLinkApple = () => typeof nativeApple()?.signIn === 'function';
function ways() {
  const ids = (S.oauth || []).filter(k => PROVIDERS[k] && (k !== 'google' || canUseGoogle()) && (!isNative() || k === 'google'));
  if (canLinkApple() && !ids.includes('apple')) ids.unshift('apple');
  if (S.emailCode || (S.emailLink && !isNative())) ids.push('email');
  return ids;
}
const oauthHtml = (note) => ways().length ? `${ways().map((k) => `<button class="btn ghost block oauth ${k}" type="button" data-oauth="${k}">${PROVIDERS[k][0]}<span>${k === 'email' && S.emailCode ? t('Continue with Email') : t(PROVIDERS[k][1])}</span></button>`).join('')}
  ${canLinkApple() ? `<p class="hint">${t('Already use Flow Day? Sign in as usual, then link Apple in Settings to keep your history.')}</p>` : ''}
  ${note ? `<p class="hint" style="text-align:center">${note}</p>` : ''}<div class="or">${t('or')}</div>` : '';
function signInContext(next) {
  const g = store.get('guest');
  return { birth: g?.birth, agree: !!g?.birth, invite: g?.invite || undefined, anonId: anonId(), lang: chosen() ? lang : undefined, next };
}
async function nativeSignIn(via, plugin, start) {
  const { idToken, authorizationCode, canceled } = await plugin.signIn({ nonce: start.nonce });
  if (canceled) return { auth: 'cancel' };
  return api('POST', 'auth/' + via + '/native', { idToken, authorizationCode });
}
function wireOAuth(next, onCancel) {
  document.querySelectorAll('[data-oauth]').forEach((btn) => btn.addEventListener('click', async () => {
    const via = btn.dataset.oauth;
    if (via === 'email') {
      const email = $('#signin [name=email]')?.value || $('#signup [name=email]')?.value || '';
      if (S.emailCode) emailCodeSheet(next, email, { onCancel });
      else emailLinkSheet(next, email, onCancel);
      return;
    }
    const plugin = via === 'google' ? nativeGoogle() : via === 'apple' && nativeApple();
    if (via === 'google' && !plugin && IN_APP) { toast(t("Google sign-in doesn't work inside {app}. Open this page in Safari or Chrome, or use email.", { app: IN_APP_NAME || t('this app') })); return; }
    btn.disabled = true;
    track('us_oauth_start', { via, guest: !!store.get('guest')?.birth });
    const t0 = Date.now();
    try {
      const r = await api('POST', `auth/${via}/start`, { ...signInContext(next), pick: store.get('signedOut') ? true : undefined, native: plugin ? true : undefined });
      if (!plugin) {
        window.addEventListener('pageshow', () => { btn.disabled = false; }, { once: true });
        location.href = r.url;
        return;
      }
      const result = await nativeSignIn(via, plugin, r);
      if (result.auth === 'cancel') return;
      authResult(result.auth, via, result.cleared);
      if (result.auth === 'ok' || result.auth === 'new') signedIn(result.next);
      else if (result.next) location.replace(result.next);
    } catch (x) {
      if (plugin) track('us_oauth_fail', { via, why: String(x.message || '').slice(0, 80), code: x.code, ms: Date.now() - t0 }); // which step failed: our server, the plugin's own check, or the system
      if (plugin && x.code !== 'network') authResult('fail', via);
      else { toast(x.message); btn.disabled = false; }
    } finally {
      if (plugin) btn.disabled = false;
    }
  }));
}

// Keep the challenge in this tab across a WebView reload. Never persist the code.
const pendingKey = 'fd.pendingEmail';
export function resumeEmailCode() {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(pendingKey)); } catch {}
  if (!saved || saved.hash !== location.hash || Date.now() - saved.at >= 600000 || !S.emailCode) return;
  if (saved.linkUid ? saved.linkUid === S.me?.user.id && canLinkApple() : !S.me && !S.noBirth)
    emailCodeSheet(saved.next, saved.email, { pending: saved, linkUid: saved.linkUid });
}
function emailCodeSheet(next, email, { onCancel, pending, linkUid }) {
  let timer, busy = false;
  const forget = () => { try { sessionStorage.removeItem(pendingKey); } catch {} };
  const panel = openSheet(`<button class="x" aria-label="${t('Close')}">×</button>
    <h2 class="h1">${linkUid ? t('Verify email to link Apple') : t('Continue with Email')}</h2>
    ${linkUid && S.me.user.hasPassword ? `<p class="hint">${t('Verifying this email for the first time disables the old password. You can set a new one in Settings.')}</p>` : ''}
    <form id="askCode"><label class="field"><span class="label">${t('Email')}</span>
      <input class="input" name="email" type="email" required maxlength="120" ${linkUid ? 'readonly' : 'autocomplete="email"'} placeholder="you@example.com" value="${esc(email)}"></label>
      <button class="btn block" type="submit">${t('Send verification code')}</button>
      ${!linkUid && !isNative() && S.emailLink ? `<button type="button" id="useLink" class="linkbtn block">${t('Email me a sign-in link')}</button>` : ''}
    </form>
    <form id="checkCode" hidden>
      <p class="muted" id="codeSent"></p>
      <label class="field"><span class="label">${t('6-digit code')}</span>
        <input name="otp" class="input" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" required></label>
      <button class="btn block" type="submit">${linkUid ? t('Link Apple Account') : t('Sign in')}</button>
      <div class="btnrow"><button class="linkbtn" type="button" id="resend"></button>
        ${linkUid ? '' : `<button class="linkbtn" type="button" id="changeEmail">${t('Change email')}</button>`}</div>
    </form><p class="err" role="alert"></p>`, 'email-code', () => { clearInterval(timer); forget(); onCancel?.(); });
  const ask = $('#askCode'), check = $('#checkCode'), resend = $('#resend'), err = panel.querySelector('.err');
  const input = check.elements.otp;
  const tick = () => {
    const seconds = Math.ceil((pending.at + 60000 - Date.now()) / 1000);
    resend.disabled = busy || seconds > 0;
    resend.textContent = seconds > 0 ? t('Resend in {s}s', { s: seconds }) : t('Resend code');
    if (seconds <= 0) clearInterval(timer);
  };
  const showCode = () => {
    ask.hidden = true; check.hidden = false;
    $('#codeSent').textContent = t('We sent a code to {email}. It expires in 10 minutes.', { email: pending.email });
    input.value = ''; input.focus();
    clearInterval(timer); timer = setInterval(tick, 1000); tick();
  };
  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true; err.textContent = '';
    const to = linkUid ? email : ask.elements.email.value.trim();
    ask.elements.email.readOnly = true;
    ask.querySelector('button').disabled = resend.disabled = true;
    try {
      const r = await api('POST', 'auth/email-code', linkUid ? { email: to, linkUid } : { email: to, ...signInContext(next) });
      if (!panel.isConnected) return;
      if (!r.mail) { err.textContent = t("We can't send email right now. Please try again later."); return; }
      pending = { email: to, next, linkUid, request: r.request, at: Date.now(), hash: location.hash };
      try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); } catch {}
      showCode();
    } catch (x) { err.textContent = x.message; }
    finally { busy = false; ask.elements.email.readOnly = !!linkUid; ask.querySelector('button').disabled = false; if (pending) tick(); }
  };
  ask.onsubmit = resend.onclick = send;
  if (!linkUid) $('#changeEmail').onclick = () => {
    if (busy) return;
    clearInterval(timer); forget(); pending = null;
    check.hidden = true; ask.hidden = false; err.textContent = ''; ask.elements.email.focus();
  };
  $('#useLink')?.addEventListener('click', () => { if (!busy) emailLinkSheet(next, ask.elements.email.value, onCancel); });
  input.oninput = () => {
    err.textContent = '';
    input.value = input.value.replace(/\D/g, '').slice(0, 6);
    if (input.value.length === 6) check.requestSubmit();
  };
  check.onsubmit = async (e) => {
    e.preventDefault();
    if (busy || !pending) return;
    busy = true; err.textContent = ''; input.readOnly = true; check.querySelector('button').disabled = true;
    try {
      const r = await api('POST', 'auth/email-code/finish', { email: pending.email, request: pending.request, code: input.value, linkUid });
      if (r.auth === 'incorrect' || r.auth === 'expired') {
        err.textContent = r.auth === 'incorrect' ? t('Incorrect code. Try again.') : t('This code is no longer valid. Request a new code.');
        input.value = ''; input.focus(); return;
      }
      forget();
      if (linkUid && r.auth === 'ok') {
        const active = panel.isConnected;
        if (active) closeSheet();
        if (active && S.me?.user.id === linkUid) await linkApple(linkUid);
        signedIn('#/settings');
        return;
      }
      authResult(r.auth, 'email', r.cleared);
      if (r.auth === 'new' || r.auth === 'ok') signedIn(r.next);
      else closeSheet();
    } catch (x) { err.textContent = x.message; }
    finally { busy = false; input.readOnly = false; check.querySelector('button').disabled = false; tick(); }
  };
  if (pending) showCode();
}

export function loginMethods() {
  const linked = S.me.linked || [], { id, username: email } = S.me.user;
  const verified = linked.some(k => ['apple', 'google', 'email'].includes(k));
  const row = (name, status) => `<div class="setrow"><span>${name}</span><small>${status}</small></div>`;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Sign-in methods')}</h2>
    <div class="linklist">
      ${linked.includes('google') ? row('Google', t('Linked')) : ''}
      ${linked.includes('apple') ? row('Apple', t('Linked')) : ''}
      ${row(t('Email'), esc(email))}
      <button id="managePassword"><span>${t('Password')}</span><small>${S.me.user.hasPassword ? t('Reset your password') : t('Set a password')} ›</small></button>
    </div>
    ${canLinkApple() && !linked.includes('apple') && (verified || S.emailCode) ? verified
      ? `<button class="btn block oauth apple" id="linkApple">${A_LOGO}${t('Link Apple Account')}</button>`
      : `<button class="btn block" id="verifyForApple">${t('Verify email to link Apple')}</button>` : ''}
    <p class="err" role="alert"></p>`);
  $('#managePassword').onclick = () => passwordSheet(email);
  $('#verifyForApple')?.addEventListener('click', () => emailCodeSheet('#/settings', email, { linkUid: id }));
  $('#linkApple')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      if (await linkApple(id)) signedIn('#/settings');
    } finally { btn.disabled = false; }
  });
}

async function linkApple(linkUid) {
  try {
    const r = await api('POST', 'auth/apple/start', { native: true, link: true, linkUid });
    const result = await nativeSignIn('apple', nativeApple(), r);
    if (result.auth === 'cancel') return;
    if (result.auth === 'linked') { toast(t('Apple Account linked')); return true; }
    if (result.auth === 'conflict') { toast(t('This Apple Account is already linked to a different account.')); return; }
    authResult('fail', 'apple');
  } catch (x) { toast(x.message); }
}

// "Email me a sign-in link": the birthday on this phone goes along like with Google, so a new email gets an account when the link is tapped
function emailLinkSheet(next, email, onCancel) {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Sign in with an email link')}</h2>
    <p class="muted" style="margin:0 0 14px">${t("We'll email you a link. Tap it to sign in — no password needed.")}</p>
    <form id="mailLink"><input class="input" name="email" type="email" autocomplete="email" required placeholder="you@example.com" value="${esc(email)}"><p class="err"></p><button class="btn block" type="submit" style="margin-top:10px">${t('Send the link')}</button></form>`, '', onCancel);
  $('#mailLink').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.err'), btn = f.querySelector('button'), to = f.email.value.trim(), g = store.get('guest');
    btn.disabled = true; err.textContent = '';
    try {
      const r = await api('POST', 'auth/email-link', { email: to, birth: g?.birth, agree: !!g?.birth, invite: g?.invite || undefined, anonId: anonId(), lang: chosen() ? lang : undefined, next });
      track('us_mail_link', { guest: !!g?.birth });
      if (r.mail === false) { err.textContent = t("We can't send email right now. Please try again later."); btn.disabled = false; return; }
      openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Check your email')}</h2>
        <p class="muted" style="margin:0 0 10px">${t('We sent a sign-in link to {email}. It works once, for 30 minutes.', { email: `<b>${esc(to)}</b>` })}</p>
        <p class="hint">${t("Don't see it? Check your spam folder, or try again in a minute.")}</p>`, '', onCancel);
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  });
}
// the link in that email: #/mail/TOKEN. Each link is used once, so a second render of this page doesn't send it again.
const usedLinks = new Set();
export async function pageMail(token) {
  view().innerHTML = `<div class="page"><h1 class="h1" style="margin-top:24px">${t('Signing you in…')}</h1></div>`;
  if (usedLinks.has(token)) return;
  usedLinks.add(token);
  let r;
  try { r = await api('POST', 'auth/email-link/finish', { token }); } catch (x) { toast(x.message); location.replace('#/signin'); return; }
  authResult(r.auth, 'email', r.cleared);
  if (r.auth === 'ok' || r.auth === 'new') signedIn(r.next || '#/today');
  else location.replace(r.next || '#/signin');
}
// what to say after Google / Apple / Facebook (us.js, from /?auth=…) or an email link (pageMail) signed someone in, or didn't
export function authResult(a, via, cleared = false) {
  if (a === 'ok' || a === 'new') {
    store.del('guest'); store.del('reveal'); store.del('signedOut'); S.guest = null; track(a === 'new' ? 'us_signup' : 'us_signin', { via });
    setTimeout(() => toast(cleared ? t("Signed in. To keep this account safe, its old password was turned off. Tap “Forgot your password?” any time to set a new one.")
      : a === 'new' ? t('Welcome to Flow Day') : t('Signed in')), 300);
    return;
  }
  const by = (m) => t(m[via] || m.google);
  const on = ways().filter((k) => k === 'google' || k === 'apple');
  const names = on.length === 2 ? t('Google or Apple') : on.length ? { google: 'Google', apple: 'Apple' }[on[0]] : '';
  const say = { young: t('Flow Day accounts are for ages 13 and up.'), disabled: t('This account has been turned off. Contact us if this is a mistake.'),
    fail: by({ google: "Google sign-in didn't go through. Please try again.", apple: "Apple sign-in didn't go through. Please try again.", facebook: "Facebook sign-in didn't go through. Please try again.", email: "That sign-in link didn't work. Please ask for a new one." }),
    expired: t('This sign-in link has expired or was already used. Please ask for a new one.'),
    // name only the sign-in buttons this site actually shows (Facebook can't vouch for an email, so it isn't one of them)
    exists: names ? t("This email already has a Flow Day account. Sign in with {ways}, or with your email and password (tap “Forgot your password?” if you don't have one).", { ways: names })
      : t("This email already has a Flow Day account. Sign in with your email and password (tap “Forgot your password?” if you don't have one)."),
    noemail: t("Facebook didn't share an email address, so we can't make an account with it. Please sign up another way.") }[a];
  track('us_oauth_back', { result: a, via });
  if (say) setTimeout(() => toast(say), 300);
}
// Refresh the account before rendering the destination. Replace the used link in browser history.
function signedIn(hash) {
  history.replaceState(null, '', hash);
  window.dispatchEvent(new Event('sixty:auth'));
}

// Keep unfinished input only for this tab's sign-in. Never put questions in links or submit them on return.
let pendingDraft;
const draftKey = 'flowday:sign-in-draft';
function setDraft(value) {
  pendingDraft = value;
  try { if (value) sessionStorage.setItem(draftKey, JSON.stringify(value)); else sessionStorage.removeItem(draftKey); } catch {}
}
function readDraft() {
  try { pendingDraft ||= JSON.parse(sessionStorage.getItem(draftKey)); } catch {}
  if (pendingDraft && Date.now() - pendingDraft.at > 30 * 60 * 1000) setDraft(null);
  return pendingDraft;
}
export function clearUnrelatedDraft(page) {
  const saved = readDraft();
  if (saved && !['signin', 'mail', 'needbirth', saved.next, ...(saved.birth ? ['home', 'reveal'] : [])].includes(page)) setDraft(null);
}
// a guest with no birthday yet is sent to the landing first: the draft waits through the birthday and the reveal
export function draftUntilBirth(next, draft) { setDraft({ next, draft, at: Date.now(), birth: true }); }
export function takeDraft(page) {
  const saved = readDraft();
  if (saved?.next !== page) return;
  setDraft(null);
  return saved.draft;
}

// Anything that needs saving asks for an account first. Returns true when it asked (the caller stops there).
export function needAccount(why, next = 'today', draft, restore) {
  if (S.me) return false;
  const origin = location.hash;
  if (draft) setDraft({ next, draft, at: Date.now() });
  // Replacing the sheet (email link) and following the sign-in link also close it.
  const cancel = draft ? () => setTimeout(() => {
    if (location.hash !== origin || !$('#sheet').hidden || !S.guest) return;
    const saved = takeDraft(next);
    if (saved) restore?.(saved);
  }, 0) : null;
  signupSheet(why, next, cancel);
  return true;
}
export function signupSheet(note, next = 'today', onCancel) {
  const g = store.get('guest');
  if (!g?.birth) { location.hash = ['plus', 'name'].includes(next) ? `#/signin?next=${next}` : '#/'; return; }
  const p = S.guest?.p || byGz(g.gz);
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="su-head">${p ? `<img src="${mid(art(p))}" alt="">` : ''}<div><h2 class="h1">${gated() ? t('Open your full Flow Day') : t('Save your Flow Day')}</h2>
    <p class="muted">${esc(note || t('Free. Keep your readings, plans and friends on any device.'))}</p></div></div>
    ${gated() ? `<ul class="su-list"><li>${t('Best hours and what to do, every day')}</li><li>${t('A calendar colored for you')}</li><li>${t('Your chart and your living guide')}</li></ul>` : ''}
    ${oauthHtml(t('By continuing you agree to the {terms} and {privacy}.', { terms: `<a href="#/terms" target="_blank">${t('Terms')}</a>`, privacy: `<a href="#/privacy" target="_blank">${t('Privacy Policy')}</a>` }))}
    <form id="signup">
      <label class="field"><span class="label">${t('Email')}</span><input class="input" name="email" type="email" autocomplete="email" required></label>
      <label class="field"><span class="label">${t('Password')}</span><input class="input" name="pw" type="password" autocomplete="new-password" minlength="8" required placeholder="${t('At least 8 characters')}"></label>
      <label class="check"><input type="checkbox" name="agree" required> <span>${t('I agree to the {terms} and {privacy}, and understand Flow Day is for reflection and fun, not advice.', { terms: `<a href="#/terms" target="_blank">${t('Terms')}</a>`, privacy: `<a href="#/privacy" target="_blank">${t('Privacy Policy')}</a>` })}</span></label>
      <p class="err"></p><button class="btn block" type="submit" style="margin-top:12px">${t('Create my free account')}</button>
    </form><p class="hint" style="text-align:center">${t('Have an account?')} <a href="#/signin?next=${next}" id="suIn">${t('Sign in')}</a></p>`, '', onCancel);
  track('us_signup_open', { why: note ? note.slice(0, 40) : 'save' });
  $('#suIn').addEventListener('click', closeSheet);
  wireOAuth('#/' + next, onCancel);
  $('#signup').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.err'), btn = f.querySelector('button[type=submit]');
    btn.disabled = true; err.textContent = '';
    try {
      await api('POST', 'auth/register', { username: f.email.value.trim(), password: f.pw.value, agree: true, birth: g.birth, invite: g.invite || undefined, anonId: anonId(), lang: chosen() ? lang : undefined });
      track('us_signup', { invite: !!g.invite });
      store.del('guest'); store.del('reveal'); S.guest = null; closeSheet(); toast(t('Welcome to Flow Day'));
      if (location.hash.startsWith('#/reveal')) history.replaceState(null, '', '#/today');
      window.dispatchEvent(new Event('sixty:auth'));
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  });
}
export function pageSignin(page) {
  const next = ['plus', 'calendar', 'oracle', 'name'].includes(page) ? '#/' + page : '#/today';
  view().innerHTML = `<div class="page"><h1 class="display" style="margin-top:8px">${t('Welcome back')}</h1>
    <form class="card" id="signin" style="margin-top:18px">
      ${oauthHtml(t('By continuing you agree to the {terms} and {privacy}.', { terms: `<a href="#/terms" target="_blank">${t('Terms')}</a>`, privacy: `<a href="#/privacy" target="_blank">${t('Privacy Policy')}</a>` }))}
      ${S.emailCode ? `<details class="password-login"><summary>${t('Sign in with a password')}</summary>` : ''}
      <label class="field"><span class="label">${t('Email')}</span><input class="input" name="email" type="email" autocomplete="username" required></label>
      <label class="field"><span class="label">${t('Password')}</span><input class="input" name="pw" type="password" autocomplete="current-password" required></label>
      <p class="err"></p><button class="btn block" type="submit" style="margin-top:12px">${t('Sign in')}</button>
      <button class="linkbtn" type="button" id="forgot" style="display:block;margin:6px auto 0">${t('Forgot your password?')}</button>
      ${S.emailCode ? '</details>' : ''}
    </form><p class="hint" style="text-align:center">${t('New here?')} <a href="#/">${t('Find your sign')}</a></p></div>`;
  wireOAuth(next);
  $('#signin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.err');
    const submit = f.querySelector('button[type=submit]');
    if (submit.disabled) return;
    submit.disabled = true; err.textContent = '';
    const g = store.get('guest'); // came from a friend's invite link: signing in connects the two of you
    try { await api('POST', 'auth/login', { username: f.email.value.trim(), password: f.pw.value, invite: g?.invite || undefined, anonId: anonId() }); track('us_signin'); store.del('guest'); S.guest = null; signedIn(next); }
    catch (x) { err.textContent = x.message; submit.disabled = false; }
  });
  $('#forgot').addEventListener('click', () => passwordSheet($('#signin [name=email]').value));
}
function passwordSheet(email) {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Reset your password')}</h2><p class="muted" style="margin:0 0 14px">${t("Enter your account email and we'll send you a link to choose a new password.")}</p>
    <form id="forgotForm"><input class="input" name="email" type="email" required placeholder="you@example.com" value="${esc(email)}"><p class="err"></p><button class="btn block" type="submit" style="margin-top:10px">${t('Send the link')}</button></form>`);
  $('#forgotForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('POST', 'auth/reset-request', { email: e.target.email.value.trim() }); track('us_reset_request');
      if (r.mail === false) { e.target.querySelector('.err').textContent = t("We can't send email right now. Please try again later."); return; }
      closeSheet(); toast(t('Check your email for the link'));
    }
    catch (x) { e.target.querySelector('.err').textContent = x.message; }
  });
}
// the link from the reset email: #/reset/TOKEN
export function pageReset(token) {
  view().innerHTML = `<div class="page"><h1 class="display" style="margin-top:8px">${t('New password')}</h1>
    <form class="card" id="resetForm" style="margin-top:18px"><label class="field"><span class="label">${t('New password')}</span><input class="input" name="pw" type="password" autocomplete="new-password" minlength="8" required placeholder="${t('At least 8 characters')}"></label>
      <p class="err"></p><button class="btn block" type="submit" style="margin-top:12px">${t('Save and sign in')}</button></form></div>`;
  $('#resetForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const err = e.target.querySelector('.err');
    try { await api('POST', 'auth/reset', { token, password: e.target.pw.value }); toast(t('Password updated — please sign in')); location.hash = '#/signin'; }
    catch (x) { err.textContent = x.message; }
  });
}

// ---------- a friend's invite link: #/i/CODE ----------
export async function pageInvite(code) {
  view().innerHTML = `<div class="page"><div class="skeleton" style="height:320px;margin-top:20px"></div></div>`;
  let inv;
  try { inv = await api('GET', 'invite/' + encodeURIComponent(code)); } catch (x) { view().innerHTML = `<div class="page"><h1 class="h1" style="margin-top:20px">${esc(x.message)}</h1><a class="btn block" href="#/" style="margin-top:20px">${t('Find your sign')}</a></div>`; return; }
  const them = inv.card?.pillar ? byGz(inv.card.pillar.gz) : null, who = inv.name && (zh || !/[一-鿿]/.test(inv.name)) ? inv.name : t('Your friend');
  if (S.me) {
    // already signed in: connect, then show the painting
    try { const r = await api('POST', 'friends/link', { code, anonId: anonId() }); store.set('pairPreview', { code, who: r.name && (zh || !/[一-鿿]/.test(r.name)) ? r.name : who, pair: r.pair, best: r.best, them: them?.cn }); track('us_pair', { from: 'link' }); location.hash = `#/pair/${encodeURIComponent(code)}?r=1`; return; } catch (x) { toast(x.message); location.hash = '#/friends'; return; }
  }
  track('us_invite_open', { sign: them?.slug });
  const known = S.guest?.birth?.date || '';
  view().innerHTML = `<div class="page">
    <span class="chip" style="margin-top:6px">${t('An invitation')}</span>
    <h1 class="display" style="margin-top:12px;font-size:clamp(36px,10vw,54px)">${them ? t('{who} is {sign}.', { who: esc(who), sign: aSign(them) }) : t('{who} is on Flow Day.', { who: esc(who) })} <em>${t('What do you two make?')}</em></h1>
    ${them ? `<div class="duo"><div><img src="${art(them)}" alt=""><div><b>${esc(who)}</b>${esc(them.name)}</div></div><div><img src="${art(S.guest?.p || S.C.pillars[0])}" alt=""${S.guest ? '' : ' style="filter:grayscale(1) opacity(.35)"'}><div><b>${t('You')}</b>${S.guest ? esc(S.guest.p.name) : t('Add your birthday')}</div></div></div>` : ''}
    <form class="card" id="pairForm" style="margin-top:14px"><label class="label" for="pday" style="display:block;margin-bottom:8px">${t('Your birthday')}</label>
      <div class="row">${dateField('pday', known)}<button class="btn" type="submit">${t('Reveal')}</button></div>
      <p class="err"></p><p class="hint">${t("{who} won't see your birthday — only the painting.", { who: esc(who) })}</p></form>
  </div>`;
  const f = $('#pairForm'), field = $('#pday');
  const go = async () => {
    if (!field.dataset.v) { field.click(); return; }
    try {
      const date = field.dataset.v, birth = S.guest?.birth?.date === date ? S.guest.birth : { date };
      const pr = await api('POST', 'pair', { code, birth: { date }, anonId: anonId() });
      await startReveal(birth, { invite: code, quick: true, stay: true });
      store.set('pairPreview', { code, who, pair: pr.pair, best: pr.best, them: them?.cn });
      track('us_pair', { from: 'invite' });
      location.hash = `#/pair/${encodeURIComponent(code)}?r=1`;
    } catch (x) { f.querySelector('.err').textContent = x.message; }
  };
  wireDateField(field, go);
  f.addEventListener('submit', (e) => { e.preventDefault(); go(); });
}

// signed in, but no birthday on the account yet (e.g. an account made without one): ask for it before anything else
export function pageNeedBirth() {
  view().innerHTML = `<div class="page"><h1 class="display" style="margin-top:8px">${t('One more thing')}</h1><p class="lede">${t('Your sign comes from your birthday. Add it to see your days.')}</p>
    <form class="card" id="nbForm" style="margin-top:16px"><label class="label" for="nbday" style="display:block;margin-bottom:8px">${t('Your birthday')}</label>
      <div class="row">${dateField('nbday')}<button class="btn" type="submit">${t('Continue')}</button></div><p class="err"></p></form>
    <p class="hint" style="text-align:center"><a href="#/" id="nbOut">${t('Sign out')}</a></p></div>`;
  const f = $('#nbForm'), field = $('#nbday');
  const go = async () => {
    if (!field.dataset.v) { field.click(); return; }
    try { await api('PUT', 'me/profile', { nickname: '', bio: '', birth: { date: field.dataset.v } }); signedIn(['#/plus', '#/calendar', '#/oracle', '#/name'].includes(location.hash) ? location.hash : '#/today'); }
    catch (x) {
      // under 13 on an account just made with Google or an email link: the server removed it and signed them out
      if (x.code === 'young') { toast(t('Flow Day accounts are for ages 13 and up.')); location.hash = '#/'; window.dispatchEvent(new Event('sixty:auth')); return; }
      f.querySelector('.err').textContent = x.message;
    }
  };
  wireDateField(field);
  f.addEventListener('submit', (e) => { e.preventDefault(); go(); });
  $('#nbOut').addEventListener('click', async (e) => { e.preventDefault(); await api('POST', 'auth/logout').catch(() => {}); import('./native.js').then((m) => m.clearWidget()); location.hash = '#/'; window.dispatchEvent(new Event('sixty:auth')); });
}
