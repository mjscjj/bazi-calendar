// Flow Day — entry and routing. Same backend and features as the Chinese edition (流日历), in English.
// Tabs: Today / Calendar / Oracle / Friends; You and Settings open from the avatar. Without an account the app still
// works on a birthday kept on this phone; saving things asks for a free account.
import { $, $$, S, api, track, closeSheet, pillarOf, byGz, art, store, you, esc, toast, hzWords, isMember, localDay, plusHidden, houseHidden, PLUS_PAGES, applyTheme, loading, iosApp } from './js/core.js';
import { pageLanding, pageReveal, pageSignin, pageInvite, pageReset, pageNeedBirth, pageMail, authResult, resumeEmailCode, clearUnrelatedDraft } from './js/onboard.js';
import { hasStore, syncStore } from './js/storekit.js';
import { t, lang, chosen, loadLang, early, save as saveLang } from './js/i18n.js';
import { langSheet, langShort } from './js/langs.js';

applyTheme();
const view = $('#view');

// Each page's code comes when it is first opened, so the first screen waits only for its own. Once that is up, the pages
// people go to next are fetched quietly (warmUp) and open at once, also if the connection drops later.
const CODE = {
  today: () => import('./js/today.js'), calendar: () => import('./js/calendar.js'), oracle: () => import('./js/oracle.js'), friends: () => import('./js/friends.js'),
  me: () => import('./js/me.js'), settings: () => import('./js/settings.js'), plus: () => import('./js/plus.js'), name: () => import('./js/name.js'),
  house: () => import('./js/house.js'), career: () => import('./js/career.js'), music: () => import('./js/music.js'), map: () => import('./js/map.js'), year: () => import('./js/year.js'), report: () => import('./js/report.js'),
};
const have = {};
let turn = 0; // which render() is the latest: code that arrives after someone has moved on draws nothing
// draw with page k's code: at once if it is here (returns nothing), otherwise when it arrives (returns a promise)
function open(k, draw) {
  if (have[k]) { draw(have[k]); return null; }
  const n = turn;
  if (view.dataset.ssr) view.innerHTML = '<i hidden></i>'; // (never quite empty: the iPhone app looks for something in here) the server's landing page isn't what they came for
  setTimeout(() => { if (!have[k] && n === turn && !window.fdBoot?.on()) view.innerHTML = `<div class="page">${loading(260)}</div>`; }, 250);
  return CODE[k]().then((m) => { have[k] = m; if (n === turn) draw(m); });
}
function couldNotLoad(e) {
  console.error(e);
  if (window.fdBoot?.on()) { window.fdBoot.fail(); return; }
  delete view.dataset.ssr;
  view.innerHTML = `<div class="page"><p class="intro">${t('Flow Day could not load. Please refresh.')}</p><button class="btn" id="reload">${t('Try again')}</button></div>`;
  $('#reload').addEventListener('click', () => location.reload());
  // a page left open across a release can't join its old code with the new: get the new one whole
  api('GET', 'version').then(() => { if (S.newBuild) location.reload(); }, () => {});
}
// how the app's start went (the iPhone app adds its own part from 1.0.6: fdStart), so a slow or failing start shows up in the events
let logged = false;
// the opening picture shows your own portrait next time (index.html)
function keepFace() { const f = you()?.natureArt?.split('/').pop(); try { if (f) localStorage.setItem('fd.face', f); else localStorage.removeItem('fd.face'); } catch {} }
function startLog() { if (logged || !iosApp()) return; logged = true; track('us_app_start', { ms: Math.round(performance.now()), tries: window.fdBoot?.tries || 0, net: navigator.connection?.effectiveType, shell: window.fdStart }); }
let warmed = false;
function warmUp() {
  if (warmed) return; warmed = true;
  import('./js/update.js').then((m) => m.startUpdates()).catch(() => {});
  setTimeout(async () => { for (const k of ['today', 'calendar', 'oracle', 'friends', 'me', 'settings', 'plus', 'name']) { try { have[k] ||= await CODE[k](); } catch { return; } } }, 1500);
}

// The account keeps the language: a saved account choice wins (and is remembered in this browser);
// an account without one takes the language chosen here. Returns true when the page must reload.
function syncLang(acct) {
  if (acct && acct !== lang) {
    saveLang(acct);
    let stuck = false; try { stuck = localStorage.getItem('fd.lang') === acct; } catch {}
    if (stuck) { location.reload(); return true; } // a browser that can't store it stays as it is instead of reloading forever
  }
  if (!acct && chosen()) api('PUT', 'me/settings', { lang }).catch(() => {});
  return false;
}
// who is looking. Called after content.json is loaded; clears the previous person's cached day.
// first: the request already on its way when the page starts. A dropped connection then is a failed load, not "signed out".
async function loadMe(first) {
  S.today = null; S.noBirth = false; S.guest = null;
  try {
    const m = await (first || api('GET', 'me'));
    S.applePurchases = m.applePurchases; S.guestPay = m.pay; S.oauth = m.oauth || []; S.emailLink = !!m.emailLink; S.emailCode = !!m.emailCode; S.appleNative = !!m.appleNative; S.appStore = m.appStore || null;
    const date = m.user?.birth?.date;
    if (m.user && !date) { S.me = null; S.noBirth = true; return; }
    S.me = date ? { ...m, p: pillarOf(date) } : null;
    if (m.user && syncLang(m.user.lang)) return 'reload';
    // the real day pillar can differ from the date when birth time and place move it past midnight (true solar time)
    if (S.me && m.user.birth.time) { try { const { card } = await api('GET', 'me/card'); S.me.p = byGz(card.pillar.gz) || S.me.p; } catch {} }
  } catch (e) { if (first && e instanceof TypeError && window.fdBoot?.on()) throw e; S.me = null; }
  if (S.me) void syncStore();
  if (!S.me) { const g = store.get('guest'); if (g?.gz && byGz(g.gz)) S.guest = { ...g, p: byGz(g.gz) }; }
}

const APP = ['today', 'calendar', 'pick', 'oracle', 'luck', 'friends', 'you', 'me', 'settings', 'music', 'map', 'career']; // a birthday is enough
const ACCOUNT = ['collection', 'recap', 'lockscreen']; // these keep things, so they need an account
const NO_TABS = ['home', 'reveal', 'signin', 'i', 'reset', 'mail', 'needbirth'];
const WITH_FOOT = ['home', 'terms', 'privacy', 'sign', 'sixty', 'how'];
let lastPath = '', firstRender = false, lastFd = 0, upFd = 0;
// where Back goes when there is no in-app page to go back to (the page was opened from a link or a reload)
const PARENT = { me: '#/today', settings: '#/today', recap: '#/me', lockscreen: '#/me', plus: '#/you', name: '#/you', house: '#/you', career: '#/you', music: '#/you', map: '#/you', year: '#/you', report: '#/year', pair: '#/friends', how: '#/', sixty: '#/', terms: '#/', privacy: '#/', sign: '#/' };
function backTo(page, q) {
  if (page === 'today' && q.get('d')) return '#/today';
  if (page === 'calendar' && q.get('t')) return '#/calendar';
  if (page === 'year' && !you()) return '#/';
  return PARENT[page] || '';
}
// a back arrow at the top left of every page below the five tabs; it steps back through the app, or up to the parent page
function topBack(page, q) {
  const to = backTo(page, q);
  let b = $('#topBack');
  if (!b && to) { b = document.createElement('button'); b.id = 'topBack'; b.type = 'button'; b.className = 'topback'; b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>'; $('.top').prepend(b);
    b.addEventListener('click', () => { if (history.state?.fd > 1) history.back(); else { upFd = history.state?.fd || 1; location.replace(b.dataset.to); } }); } // up to the parent in place, so Back never bounces between the two
  if (b) { b.hidden = !to; b.dataset.to = to; b.setAttribute('aria-label', t('Back')); }
  document.body.classList.toggle('has-back', !!to);
}
function render() {
  if (!S.C) return; // content still loading (a tap on the first paint): the boot renders the current hash once it arrives
  const h = location.hash.replace(/^#/, '') || '/', [path, qs] = h.split('?'), parts = path.split('/').filter(Boolean), q = new URLSearchParams(qs || '');
  closeSheet();
  // a full-screen moment left by navigating away (e.g. Back during the name reveal): remove it and let the page scroll again
  document.querySelectorAll('.theater').forEach((x) => { x.remove(); document.body.style.overflow = ''; });
  const reveal = q.get('r') === '1' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let page = parts[0] || (you() ? 'today' : 'home');
  // a shared link into the app (e.g. #/calendar?t=…) opened by someone with no birthday yet: remember it, show the landing,
  // and go there once they have a birthday (they arrive on Today after the reveal)
  if (!firstRender && APP.includes(page) && !you() && parts[0] && page !== 'today' && /[?&](utm_source|src)=/.test(location.search)) store.set('after', { h, at: Date.now() });
  firstRender = true; // only the page a shared link opened with counts, not pages tapped later
  const after = you() && page === 'today' && store.get('after');
  if (after) { store.del('after'); if (Date.now() - after.at < 86400000) { location.hash = '#' + after.h; return; } }
  if (S.noBirth && !['terms', 'privacy'].includes(page)) page = 'needbirth';
  else if (APP.includes(page) && !you()) page = 'home';
  else if (ACCOUNT.includes(page) && !S.me) page = you() ? 'me' : 'home';
  if (((PLUS_PAGES.includes(page) || (page === 'report' && !S.me?.report)) && plusHidden()) || (page === 'house' && houseHidden())) { location.replace('#/you'); return; }
  clearUnrelatedDraft(page === 'pick' ? 'calendar' : page === 'luck' ? 'oracle' : page);
  turn++;
  let code = parts[1] || '', wait = null; // wait: this page's code is still on its way
  try { code = decodeURIComponent(code); } catch {}
  if (page === 'today') wait = open('today', (m) => m.pageToday(q.get('d')));
  else if (page === 'calendar' || page === 'pick') { page = 'calendar'; wait = open('calendar', (m) => m.pageCalendar(q.get('t'))); }
  else if (page === 'friends') wait = open('friends', (m) => m.pageFriends());
  else if (page === 'oracle' || page === 'luck') { page = 'oracle'; wait = open('oracle', (m) => m.pageOracle(q.get('tab'), q.get('do'))); }
  else if (page === 'recap') wait = open('me', (m) => m.pageRecap(q.get('m')));
  else if (page === 'lockscreen') wait = open('me', (m) => m.pageLockscreen());
  else if (page === 'me' && ['chart', 'life'].includes(q.get('tab'))) { location.replace('#/you?tab=' + q.get('tab')); return; } // where they were before they had a tab
  else if (page === 'you') wait = open('me', (m) => m.pageYou(q.get('tab')));
  else if (page === 'me' || page === 'settings') { page = 'me'; wait = open('settings', (m) => m.pageSettings()); } // the avatar's page: footprints and settings
  else if (page === 'plus') wait = open('plus', (m) => m.pagePlus());
  else if (page === 'name') wait = open('name', (m) => m.pageName());
  else if (page === 'house') wait = open('house', (m) => m.pageHouse()); // Home Harmony
  else if (page === 'career') wait = open('career', (m) => m.pageCareer()); // Career Compass
  else if (page === 'music') wait = open('music', (m) => m.pageMusic(q.get('m')));
  else if (page === 'map') wait = open('map', (m) => m.pageMap());
  else if (page === 'year') wait = open('year', (m) => m.pageYear(q.get('c'), q.get('go') === '1')); // My 2027: open to anyone, it asks for a birthday itself
  else if (page === 'report') wait = open('report', (m) => m.pageReport()); // the written report of My 2027
  else if (page === 'collection') { location.replace('#/recap'); return; } // the old collection of 60 is gone; the month recap took its place
  else if (page === 'reveal') pageReveal();
  else if (page === 'signin') pageSignin(q.get('next'));
  else if (page === 'reset' && parts[1]) pageReset(parts[1]);
  else if (page === 'mail' && parts[1]) pageMail(parts[1]);
  else if (page === 'terms' || page === 'privacy') { const kind = page; wait = open('me', (m) => m.pageLegal(kind)); }
  else if (page === 'how') wait = open('me', (m) => m.pageHow());
  else if (page === 'i' && parts[1]) pageInvite(parts[1]);
  else if (page === 'pair' && parts[1]) wait = open('friends', (m) => m.pagePair(code, reveal));
  else if (page === 'needbirth') pageNeedBirth();
  else if (page === 'sign' && parts[1]) wait = open('me', (m) => m.pageSign(parts[1], reveal));
  else if (page === 'sixty') wait = open('me', (m) => m.pageSixty());
  else { page = 'home'; pageLanding(); }
  delete view.dataset.ssr; // from here on the view is ours, not the server's first paint
  document.body.classList.toggle('has-tabs', !!you() && !NO_TABS.includes(page));
  document.body.classList.toggle('with-foot', WITH_FOOT.includes(page));
  topRight(page);
  const drawn = () => { keepFace(); window.fdBoot?.done(); warmUp(); startLog(); }, n = turn; // the page is there: the loading picture goes
  if (wait) wait.then(drawn, (e) => { if (n === turn) couldNotLoad(e); }); else drawn();
  if (history.state?.fd) lastFd = history.state.fd; else { lastFd = upFd || lastFd + 1; upFd = 0; history.replaceState({ fd: lastFd }, ''); } // how deep into the app this entry is
  topBack(page, q);
  const tab = page === 'pair' ? 'friends' : PARENT[page] === '#/you' ? 'you' : page;
  $$('.tabs a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('.tabs [data-tab=you]')?.classList.toggle('dot', page !== 'you' && isMember() && store.get('youDay') !== localDay()); // today's reason to come is waiting for a member
  if (path !== lastPath) { scrollTo(0, 0); lastPath = path; track('us_visit', { page, guest: !S.me && !!S.guest }); }
  if (q.get('r') === '1') { q.delete('r'); const rest = q.toString(); history.replaceState(history.state, '', `#${path}${rest ? '?' + rest : ''}`); }
}
// top right: your avatar (opens your footprints and settings); "Sign in" for anyone without an account (not on needbirth: they're signed in, the birthday is missing)
function topRight(page) {
  const p = you(), mine = ['me', 'collection', 'recap', 'lockscreen'].includes(page);
  const badge = hasStore() ? 'Plus' : t('Signature');
  const paid = isMember(); // a real paid member (the beta's everyone-is-a-member doesn't count)
  $('#topRight').innerHTML = `<button class="toplang" id="langBtn" aria-label="${esc(t('Language'))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/></svg><span>${langShort()}</span></button>${!S.me && !['signin', 'reveal', 'needbirth'].includes(page) ? `<a class="toplink" href="#/signin${['plus', 'name'].includes(page) ? '?next=' + page : ''}">${t('Sign in')}</a>` : ''}
    ${p && !['reveal', 'signin'].includes(page) ? `<a class="avatar me-chip${paid ? ' paid' : ''}" href="#/me" aria-label="${esc(t('{name} · footprints and settings', { name: p.name }))}${paid ? ' · ' + esc(badge) : ''}"${mine ? ' aria-current="page"' : ''}><img src="${art(p)}" alt=""><span><small>${paid ? `<i aria-hidden="true">✦</i> ${badge}` : t('You')}</small>${esc(p.name)}</span></a>` : ''}`;
}
document.addEventListener('click', (e) => { const a = e.target.closest?.('[data-up]'); if (a) track('us_plus_entry', { from: a.dataset.up }); }); // which feature led to the membership page
$('#topRight').addEventListener('click', (e) => { if (e.target.closest('#langBtn')) langSheet(); });
addEventListener('hashchange', render);
// the footer links to the plain /terms and /privacy; a tap here opens the same text as a page of the app, in this language
document.getElementById('legalLinks').addEventListener('click', (e) => {
  const a = e.target.closest('a'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); location.hash = '#' + a.getAttribute('href');
});
addEventListener('flowday:badge', () => topRight(location.hash.split('/')[1]));
addEventListener('flowday:membership', () => {
  if (S.me) topRight(location.hash.split('/')[1]);
  if ($('#sheet').hidden && /^#\/(plus|music|name|friends|oracle|you|me|settings)\b/.test(location.hash)) render();
});
// tapping the tab you're already on refreshes it (back to today on Today)
$$('.tabs a').forEach((a) => a.addEventListener('click', () => { if (location.hash === a.getAttribute('href')) render(); }));
// coming back to an app left open overnight: move to the new day
let openedOn = new Date().toDateString();
addEventListener('visibilitychange', () => { if (document.hidden || new Date().toDateString() === openedOn) return; openedOn = new Date().toDateString(); if (you()) { S.today = null; render(); } });
// signing in or out, or changing birth details: reload who is looking, then redraw
addEventListener('sixty:auth', async () => { if (await loadMe() !== 'reload') { render(); giftLanding(); } });

// a friend's lucky pouch by link (?gift=…), kept until someone signs in: luck.js takes it from there
function giftLanding() { if (new URLSearchParams(location.search).has('gift') || store.get('giftToken')) import('./js/luck.js').then((m) => m.giftLanding()).catch(() => {}); }
// came through a share link: pv= only gave the page that link's title (server/us-site.js withPreview), so it goes from the address
function dropPreview() {
  const sp = new URLSearchParams(location.search); if (!sp.has('pv')) return;
  sp.delete('pv'); const rest = sp.toString();
  try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch {}
}
// back from Google, Apple or Facebook (see onboard.js): /?auth=ok|new|young|disabled|fail|cancel|exists|noemail
function googleReturn() {
  const sp = new URLSearchParams(location.search), a = sp.get('auth'), via = sp.get('via') || '';
  if (!a) return;
  sp.delete('auth'); sp.delete('via'); const rest = sp.toString();
  try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch {}
  authResult(a, via);
}

const firstMe = api('GET', 'me'); firstMe.catch(() => {});
Promise.all([early(lang === 'en' ? 'content.json' : `content.${lang}.json`), loadLang(), window.fdBoot?.styles, window.fdBoot?.painted])
  .then(async ([c]) => { S.C = c; hzWords(); if (await loadMe(firstMe) !== 'reload') { window.fdBoot?.draw(); dropPreview(); googleReturn(); render(); resumeEmailCode(); giftLanding(); } })
  .catch(couldNotLoad);
