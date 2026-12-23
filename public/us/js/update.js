// Something newer is out: a new release of the site (the web and the iPhone app both show it), or a new iPhone app in the App Store.
// Told in two places that say the same thing: a small card over the tabs that can be put away, and a line on You and in
// Settings that stays. Someone who comes back after a while, in the middle of nothing, simply gets the new site.
import { $, S, api, store, track, esc, t, iosApp, shellVersion, toast } from './core.js';

const HALF_HOUR = 1800000, TWO_WEEKS = 14 * 86400000;
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
// the version waiting in the App Store, for someone whose app is older (remembered, so You and Settings know it from the start)
export const appUpdate = () => { const v = S.appLatest || store.get('appLatest'); return iosApp() && S.appStore && v && older(shellVersion(), v) ? v : null; };
export const siteUpdate = () => S.newBuild || null; // core.js notices it on any answer from the server

let checked = 0, left = 0, put = null, again = null, closedOn = null; // put: the site release whose card was put away; closedOn: the page it happened on, which shows no other card
export async function check() {
  checked = Date.now();
  const r = await api('GET', 'version' + (iosApp() ? '?app=1' : ''));
  if (r.app) { S.appLatest = r.app; store.set('appLatest', r.app); }
}

export function refresh(how) {
  track('us_update', { kind: 'site', how });
  if (how !== 'auto') try { sessionStorage.setItem('fd.updated', '1'); } catch {}
  setTimeout(() => location.reload(), 120); // lets the event leave
}

const page = () => location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
const writing = () => [...document.querySelectorAll('#view textarea, #view input')].some((x) => !['radio', 'checkbox', 'range', 'hidden', 'button'].includes(x.type) && (x === document.activeElement || x.value.trim()));
const onTop = () => !$('#sheet').hidden || !!document.querySelector('.theater') || !!window.fdBoot?.on();
const OWN_LINE = ['me', 'settings']; // these pages have their own line, so no card
// signing in, paying, choosing a name: not the moment
const busy = () => onTop() || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) || ['signin', 'reveal', 'reset', 'mail', 'plus', 'name', 'i', ...OWN_LINE].includes(page());
// these can be halfway through something that a reload would lose
const calm = () => !onTop() && !writing() && !['signin', 'reveal', 'reset', 'mail', 'plus', 'name', 'i', 'oracle', 'luck', 'music', 'house'].includes(page());

const words = (kind, v) => (kind === 'app'
  ? { title: t('Update Flow Day'), line: t('Version {v} is in the App Store.', { v }), go: t('Update') }
  : { title: t('Flow Day has a new version'), line: t('Refresh to get it. Everything you saved stays.'), go: t('Refresh') });
const goButton = (kind, w, cls) => (kind === 'app' ? `<a class="${cls}" href="${esc(S.appStore)}" target="_blank" rel="noopener" data-update="app">${w.go}</a>` : `<button type="button" class="${cls}" data-update="site">${w.go}</button>`);

function hide() { $('#update')?.remove(); document.body.classList.remove('has-update'); }
export function notice() {
  clearTimeout(again);
  const line = $('#updLine'); // painted only when it says something else: a tap on it must not land on a line just replaced
  if (line && line.dataset.now !== lineNow()) { line.innerHTML = updateLine(); line.dataset.now = lineNow(); }
  const v = appUpdate(), b = siteUpdate(), skip = store.get('updateSkip');
  const kind = b && put !== b ? 'site' : v && !(skip?.v === v && Date.now() - skip.at < TWO_WEEKS) && document.body.classList.contains('has-tabs') ? 'app' : null;
  if (!kind || location.hash === closedOn) return hide();
  closedOn = null;
  if (busy()) { hide(); if (!OWN_LINE.includes(page())) again = setTimeout(notice, 5000); return; }
  if ($('#update')?.dataset.kind === kind) return;
  hide();
  const w = words(kind, v), el = document.createElement('div');
  el.id = 'update'; el.dataset.kind = kind; el.setAttribute('role', 'status');
  el.innerHTML = `<img src="logo-96.png" alt="" width="38" height="38"><p><b>${w.title}</b><small>${w.line}</small></p>${goButton(kind, w, 'btn sm')}<button type="button" class="upd-x" aria-label="${esc(t('Close'))}">×</button>`;
  document.body.append(el); document.body.classList.add('has-update');
  const done = () => { if (kind === 'app') store.set('updateSkip', { v, at: Date.now() }); else put = b; hide(); };
  el.querySelector('.upd-x').addEventListener('click', () => { track('us_update', { kind, how: 'close' }); done(); closedOn = location.hash; }); // the other kind, if there is one, waits for the next page
  if (kind === 'app') el.querySelector('a').addEventListener('click', done);
  track('us_update', { kind, how: 'show' });
}

// the line on You: only when there is something to get
export const lineNow = () => siteUpdate() || appUpdate() || '';
export function updateLine() {
  const v = appUpdate(), kind = siteUpdate() ? 'site' : v ? 'app' : null;
  if (!kind) return '';
  const w = words(kind, v);
  return `<div class="card upd-line"><img src="logo-96.png" alt="" width="34" height="34"><p><b>${w.title}</b><small>${w.line}</small></p>${goButton(kind, w, 'btn sm')}</div>`;
}
// the line in Settings: always there, so anyone can look for themselves
export function updateRow() {
  const v = appUpdate(), app = iosApp() && S.appStore ? t('Version {v}', { v: shellVersion() }) : '';
  if (siteUpdate()) return `<button type="button" data-update="site"><span>${t('Flow Day has a new version')}<i class="upd-dot"></i></span><small>${t('Refresh')} ›</small></button>`;
  if (v) return `<a href="${esc(S.appStore)}" target="_blank" rel="noopener" data-update="app"><span>${t('Update Flow Day')}<i class="upd-dot"></i></span><small>${t('Version {v}', { v })} · App Store ›</small></a>`;
  return `<button type="button" id="updCheck"><span>${t('Check for updates')}</span><small>${app} ›</small></button>`;
}
export function bindUpdateRow(redraw) {
  $('#updCheck')?.addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await check(); if (!b.isConnected) return; if (siteUpdate() || appUpdate()) redraw(); else toast(t("You're on the latest version.")); } catch { toast(t("Couldn't check. Try again later.")); } finally { b.disabled = false; }
  });
}

export function startUpdates() {
  try { if (sessionStorage.getItem('fd.updated')) { sessionStorage.removeItem('fd.updated'); toast(t("You're on the latest version.")); } } catch {}
  document.addEventListener('click', (e) => { const x = e.target.closest?.('[data-update]'); if (!x) return; if (x.dataset.update === 'site') refresh('tap'); else track('us_update', { kind: 'app', how: 'tap' }); });
  addEventListener('flowday:build', notice);
  addEventListener('hashchange', () => setTimeout(notice, 400));
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { left = Date.now(); return; }
    const back = Date.now(), gone = left && back - left >= HALF_HOUR;
    if (!gone && back - checked < HALF_HOUR) return;
    try { await check(); } catch { return; } // no connection: stay with what is on screen
    // only right as they come back; after a few seconds they are already doing something
    if (gone && siteUpdate() && calm() && Date.now() - back < 4000) refresh('auto'); else notice();
  });
  setTimeout(() => check().then(notice, () => {}), 4000);
}
