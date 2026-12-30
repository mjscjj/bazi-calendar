import { aiSettings, toggleAI } from './ai-permissions.js';
// The avatar's page: your footprints, then the settings: birth details (all picked, none typed), name, appearance, sounds, lock screen, calendar app, help and account.
// Works for guests too: their birth details stay on this phone.
import { you, art, signName, elOf, elStyle, loading, $, $$, esc, S, api, store, track, toast, closeSheet, openSheet, soundOn, sfx, fmt, ageOf, t, zh, isMember, plusHidden, iosApp, applyTheme } from './core.js';
import { updateRow, bindUpdateRow } from './update.js';
import { pickDate, pickTime, pickCity, timeLabel, cityLabel, loadCityNames } from './pickers.js';
import { needAccount, setGuest, loginMethods } from './onboard.js';
import { langName } from './i18n.js';
import { langSheet } from './langs.js';
import { canReminder, reminderStatus, setReminder, cancelReminder, clearWidget } from './native.js';
import { footprints } from './me.js';
import { updateLine, lineNow } from './update.js';

const view = () => $('#view');
const FB_TYPE = '建议'; // the Chinese edition's feedback category; the US edition files everything as a suggestion
const birthNow = () => ({ ...(S.me ? S.me.user.birth : S.guest?.birth) });

let toBirth = false; // sent here to fill in a birth detail: past the footprints, straight to it
export function pageSettings() {
  const b = birthNow(), u = S.me?.user, p = you();
  const seg = (attr, opts, cur) => `<div class="seg">${opts.map(([v, l]) => `<button ${attr}="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;
  view().innerHTML = `<div class="page set2" style="${elStyle(elOf(p))}">
    <div id="updLine" data-now="${esc(lineNow())}">${updateLine()}</div>
    <div class="set-who"><img src="${art(p)}" alt=""><div><h1 class="h1">${esc(u?.nickname || signName(p))}</h1><p class="small" id="since">${u ? '' : t('Your birthday stays on this phone.')}</p></div></div>
    ${u ? `<div class="sec set-foot"><div class="sec-h"><h2 class="h3">${t('Footprints')}</h2></div><div class="card" id="footBox">${loading(300)}</div></div>` : ''}
    <h2 class="h2 set-h" id="setTop">${t('Settings')}</h2>
    <div class="sec"><div class="sec-h"><h2 class="h3">${t('Your birth details')}</h2></div>
      <div class="card linklist">
        <button data-e="date"><span>${t('Birthday')}</span><small>${b.date ? fmt(b.date, 'long') : t('Add')} ›</small></button>
        <button data-e="time"><span>${t('Birth time')}</span><small>${b.time ? timeLabel(b.time) : t('Add')} ›</small></button>
        <button data-e="city"${b.time ? '' : ' disabled style="opacity:.55;cursor:default"'}><span>${t('Birth place')}</span><small id="cityVal">${b.city ? esc(cityLabel(b.city)) : b.time ? t('Add') : t('Add a birth time first')} ›</small></button>
        <div class="setrow"><span>${t('Sex at birth')}</span>${seg('data-sex', [['女', t('Female')], ['男', t('Male')], ['', t('Not set')]], b.gender || '')}</div>
      </div><p class="hint">${t('Time and place sharpen your hour sign. Sex at birth sets the direction of your ten-year cycles.')}${S.me ? '' : (zh ? '' : ' ') + t('Without an account these stay on this phone.')}</p></div>
    ${S.me ? `<div class="sec"><div class="sec-h"><h2 class="h3">${t('Account')}</h2></div><div class="card linklist">
        <button data-a="name"><span>${t('First name')}</span><small>${esc(u.nickname || t('Add'))} ›</small></button>
        <div class="setrow"><span>${t('Email')}</span><small>${esc(u.username)}</small></div>
        <button data-a="methods"><span>${t('Sign-in methods')}</span><small>›</small></button>
        ${plusHidden() || !isMember() ? '' : `<a href="#/plus"><span>${t('Membership')}</span><small>${t('Member until {date}', { date: fmt(S.me.access.memberUntil.slice(0, 10), 'long') })} ›</small></a>`}</div></div>`
      : `<div class="sec"><div class="card"><h3 class="h3">${t('Keep your days on any device')}</h3><p class="small" style="margin:4px 0 12px;color:var(--ink-2)">${t('A free account keeps your collection, moods, plans, oracle journal and friends.')}</p><div class="btnrow"><button class="btn sm" id="stSave">${t('Create a free account')}</button><a class="btn sm ghost" href="#/signin">${t('Sign in')}</a></div></div></div>`}
    <div class="sec"><div class="sec-h"><h2 class="h3">${t('App')}</h2></div><div class="card linklist">
      <button data-a="lang"><span>${t('Language')}</span><small>${langName()} ›</small></button>
      <div class="setrow"><span>${t('Appearance')}</span>${seg('data-look', [['light', t('Light')], ['dark', t('Dark')], ['auto', t('Auto')]], store.get('theme') || 'light')}</div>
      <div class="setrow"><span>${t('Sounds')}</span>${seg('data-sound', [['1', t('On')], ['0', t('Off')]], soundOn() ? '1' : '0')}</div>
      ${updateRow()}
      ${S.appStore && !iosApp() ? `<a href="${esc(S.appStore)}" target="_blank" rel="noopener" id="getApp"><span>${t('Get the iPhone app')}</span><small>App Store ›</small></a>` : ''}
      ${canReminder() ? `<button data-a="remind"><span>${t('Daily reminder')}</span><small id="remindVal">›</small></button>` : ''}
      ${S.me ? `<a href="#/lockscreen"><span>${t('Living lock screen')}</span><small>${t('Repainted every morning')} ›</small></a>
      <div class="setrow"><span>${t('Phone calendar')}</span><div class="btnrow"><button class="btn sm ghost" data-feed="apple">Apple</button><button class="btn sm ghost" data-feed="google">Google</button></div></div>` : ''}
    </div>${S.me ? `<p class="hint">${t('The calendar feed adds a daily line with your level and best hours, plus your saved plans.')}</p>` : ''}</div>
    ${aiSettings()}
    <div class="sec"><div class="sec-h"><h2 class="h3">${t('Help')}</h2></div><div class="card linklist">
      <a href="#/how"><span>${t('How Flow Day works')}</span><small>›</small></a>
      <button data-a="fb"><span>${t('Send feedback')}</span><small>${t('Ideas, bugs, anything')} ›</small></button>
      <a href="#/terms"><span>${t('Terms of Use')}</span><small>›</small></a><a href="#/privacy"><span>${t('Privacy Policy')}</span><small>›</small></a></div></div>
    <div class="sec"><div class="card linklist">${S.me ? `<button data-a="out"><span>${t('Sign out')}</span></button><button data-a="del" class="danger"><span>${t('Delete my account')}</span></button>`
      : `<button data-a="restart" class="danger"><span>${t('Start over with a different birthday')}</span></button>`}</div>
</div>
  </div>`;
  if (b.city && zh) loadCityNames().then(() => { const el = $('#cityVal'); if (el) el.textContent = `${cityLabel(b.city)} ›`; });
  if (u) footprints($('#footBox'));
  if (toBirth) { toBirth = false; requestAnimationFrame(() => $('#setTop')?.scrollIntoView()); }
  $$('[data-e]').forEach((x) => x.addEventListener('click', () => { if (!x.disabled) editBirth(x.dataset.e); }));
  $$('[data-sex]').forEach((x) => x.addEventListener('click', () => saveBirth({ ...birthNow(), gender: x.dataset.sex || null })));
  $('[data-a=lang]').addEventListener('click', langSheet);
  bindUpdateRow(pageSettings);
  $$('[data-look]').forEach((x) => x.addEventListener('click', () => { store.set('theme', x.dataset.look); applyTheme(); $$('[data-look]').forEach((y) => y.setAttribute('aria-pressed', String(y === x))); }));
  $$('[data-sound]').forEach((x) => x.addEventListener('click', () => { store.set('sound', +x.dataset.sound); $$('[data-sound]').forEach((y) => y.setAttribute('aria-pressed', String(y === x))); if (+x.dataset.sound) sfx('chime'); }));
  $$('[data-ai]').forEach(b => b.onclick = () => toggleAI(b));
  $$('[data-feed]').forEach((x) => x.addEventListener('click', () => addFeed(x.dataset.feed)));
  $('#stSave')?.addEventListener('click', () => needAccount());
  $('[data-a=methods]')?.addEventListener('click', loginMethods);
  $('[data-a=name]')?.addEventListener('click', nameSheet);
  $('[data-a=fb]').addEventListener('click', feedbackSheet);
  if (canReminder()) { showReminder(); $('[data-a=remind]').addEventListener('click', reminderSheet); }
  $('[data-a=out]')?.addEventListener('click', async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const result = await api('POST', 'auth/logout');
      if (!result.ok) throw new Error();
    } catch {
      button.disabled = false;
      toast(t('Sign-out was not confirmed. Check your connection and try again.'));
      return;
    }
    store.set('signedOut', 1); // show the account picker next time
    clearWidget();
    S.me = null; location.hash = '#/'; window.dispatchEvent(new Event('sixty:auth'));
  });
  $('[data-a=del]')?.addEventListener('click', deleteSheet);
  $('[data-a=restart]')?.addEventListener('click', () => { if (!confirm(t('Forget your birthday on this phone and start over?'))) return; store.del('guest'); store.del('reveal'); S.guest = null; location.hash = '#/'; window.dispatchEvent(new Event('sixty:auth')); });
}

// open one picker and save; also used from You (add birth time, add sex at birth)
export async function editBirth(field) {
  const b = birthNow();
  if (field === 'sex') { toBirth = true; location.hash = '#/settings'; return; }
  if (field === 'date') { const v = await pickDate(b.date); if (v) saveBirth({ ...b, date: v }); return; }
  if (field === 'time') {
    const v = await pickTime(b.time || null);
    if (v === null) return;
    if (!v) return saveBirth({ ...b, time: null, city: null });
    const next = { ...b, time: v };
    if (!b.city) { const c = await pickCity(''); if (c) next.city = c; }
    return saveBirth(next);
  }
  if (field === 'city') { const v = await pickCity(b.city || ''); if (v !== null) saveBirth({ ...b, city: v || null }); }
}
async function saveBirth(b) {
  const birth = { date: b.date, time: b.time || null, city: b.time && b.city ? b.city : null, gender: b.gender || null };
  if (ageOf(birth.date) < 13) { toast(t('Flow Day is for ages 13 and up.')); return; }
  try {
    if (S.me) {
      await api('PUT', 'me/profile', { nickname: S.me.user.nickname || '', bio: S.me.user.bio || '', birth });
      track('us_profile', { time: !!birth.time, place: !!birth.city, sex: !!birth.gender });
    } else {
      const { card } = await api('POST', 'preview/card', { birth });
      setGuest({ ...store.get('guest'), birth, gz: card.pillar.gz });
    }
    S.today = null; toast(t('Saved'));
    window.dispatchEvent(new Event('sixty:auth'));
  } catch (x) { toast(x.message); }
}
function nameSheet() {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Your first name')}</h2><p class="muted" style="margin:0 0 12px">${t('Friends see it next to the painting you make together.')}</p>
    <form id="nmForm"><input class="input" name="n" maxlength="12" autocomplete="given-name" value="${esc(S.me.user.nickname || '')}"><p class="err"></p><button class="btn block" type="submit" style="margin-top:10px">${t('Save')}</button></form>`);
  $('#nmForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('PUT', 'me/profile', { nickname: e.target.n.value.trim(), bio: S.me.user.bio || '', birth: S.me.user.birth }); closeSheet(); toast(t('Saved')); window.dispatchEvent(new Event('sixty:auth')); }
    catch (x) { e.target.querySelector('.err').textContent = x.message; }
  });
}
export function feedbackSheet() {
  if (needAccount(t('Create a free account to send feedback.'))) return;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Send feedback')}</h2><p class="muted" style="margin:0 0 12px">${t('We read every note. Thank you for helping shape Flow Day.')}</p>
    <form id="fbForm"><textarea class="input" name="t" rows="5" maxlength="500" required placeholder="${t('What should we know?')}"></textarea>
<p class="err"></p><button class="btn block" type="submit" style="margin-top:10px">${t('Send')}</button></form>`);
  $('#fbForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('POST', 'feedback', { type: FB_TYPE, content: e.target.t.value.trim(), contact: S.me.user.username }); closeSheet(); toast(t('Thank you!')); }
    catch (x) { e.target.querySelector('.err').textContent = x.message; }
  });
}
function deleteSheet() {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Delete your account')}</h2>
    ${S.me?.appleSubscription ? `<p class="hint">${t('Deleting your Flow Day account does not cancel your Apple subscription.')}</p>` : ''}
    <p class="muted" style="margin:0 0 12px">${t("This permanently deletes your account, birth details, plans, friends and history. It can't be undone.")}</p>
    <form id="delForm">${S.me.user.hasPassword ? `<label class="field"><span class="label">${t('Type your password to confirm')}</span><input class="input" name="pw" type="password" autocomplete="current-password" required></label>`
      : `<label class="field"><span class="label">${t('Type your email to confirm')}</span><input class="input" name="email" type="email" autocomplete="off" required placeholder="${esc(S.me.user.username)}"></label>`}
    <p class="err"></p><button class="btn block danger-btn" type="submit" style="margin-top:10px">${t('Delete everything')}</button></form>`);
  $('#delForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('POST', 'me/delete', e.target.pw ? { password: e.target.pw.value } : { email: e.target.email.value }); closeSheet(); S.me = null; clearWidget(); toast(t('Your account has been deleted')); location.hash = '#/'; window.dispatchEvent(new Event('sixty:auth')); }
    catch (x) { e.target.querySelector('.err').textContent = x.message; }
  });
}
async function addFeed(kind) {
  try {
    const f = await api('GET', 'me/calendar-feed');
    track('us_feed', { kind });
    if (kind === 'google') window.open('https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(f.webcal), '_blank');
    else location.href = f.webcal;
  } catch (e) { toast(e.message); }
}

// Daily reminder (iOS app only): a local notification at a time they pick; nothing is sent to the server
const REMIND_HOURS = [7, 8, 9, 12, 18, 21];
async function showReminder() {
  let r; try { r = await reminderStatus(); } catch { return; }
  const el = $('#remindVal'); if (!el) return;
  el.textContent = `${r.on ? timeLabel(`${String(r.hour).padStart(2, '0')}:${String(r.minute).padStart(2, '0')}`) : t('Off')} ›`;
}
async function reminderSheet() {
  let r = {}; try { r = await reminderStatus(); } catch {}
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Daily reminder')}</h2>
    <p class="muted" style="margin:0 0 14px">${t('A quiet nudge to open your day. It is set on this iPhone only.')}</p>
    <div class="chips">${REMIND_HOURS.map((h) => `<button class="pill" data-h="${h}" aria-pressed="${!!r.on && r.hour === h && r.minute === 0}">${timeLabel(`${String(h).padStart(2, '0')}:00`)}</button>`).join('')}</div>
    ${r.on ? `<button class="btn ghost block" id="remindOff" style="margin-top:16px">${t('Turn off')}</button>` : ''}`);
  $$('#sheet [data-h]').forEach((b) => b.addEventListener('click', async () => {
    const hour = +b.dataset.h;
    try {
      const res = await setReminder({ hour, minute: 0, title: t('Your day is ready'), body: t("See today's best hours and what to make room for.") });
      if (!res.on) { toast(t('Notifications are off for Flow Day. Turn them on in iPhone Settings.')); return; }
      track('us_reminder', { hour });
      toast(t('Reminder set for {time}', { time: timeLabel(`${String(hour).padStart(2, '0')}:00`) }));
      closeSheet(); showReminder();
    } catch { toast(t('Could not set the reminder. Please try again.')); }
  }));
  $('#remindOff')?.addEventListener('click', async () => {
    try { await cancelReminder(); } catch {}
    track('us_reminder', { hour: null }); toast(t('Reminder off')); closeSheet(); showReminder();
  });
}
