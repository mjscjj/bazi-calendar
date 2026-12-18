// Soul Music: #/music (?m=YYYY-MM for an earlier month). Your song for the month, written from your birthday (song.js makes
// the sound; /api/music gives the recipe). The song is named like a line of verse: the season, then your lucky elements
// and the month's own element as pictures (running water, distant bells, in thin mist). Under the player the page shows
// why the song is yours without any music terms: what element you are, and one circle per element in the song, its size
// its share: your lucky elements, then the month's element (yin or yang, 10%; 5% when it works against you).
// Members hear the song, get a new one each month and keep the earlier months below. Everyone else gets a teaser, to make
// them curious: the song's name is there, the player is locked, and the circles after the first are veiled (a misty
// circle with a question mark). The server sends them the elements but nothing a song could be written from.
// The first 30 seconds are rendered first and start playing; the rest is written meanwhile and swapped in at the same spot.
// Finished songs are kept on this device (IndexedDB), so they open at once next time.
import { $, esc, S, api, t, you, art, elOf, stemOf, signName, elStyle, loading, MONTHS, LOCALE, track, store } from './core.js';
import { needAccount } from './onboard.js';
import { hasStore, offer } from './storekit.js';
import { BRAND, elName } from './plus.js';
import { renderSong, writeSong, wavBlob, players } from './song.js';
import { elColor, seasonOf, whereOf, poemOf, songColors, SCENE_IN } from './songname.js';

const view = () => $('#view');
const INSTS = { east: () => [t('Bamboo Flute'), t('Plucked Strings'), t('Clay Flute'), t('Bells'), t('Qin')], west: () => [t('Flute'), t('Violin'), t('Cello'), t('Celesta'), t('Felt Piano')] };
const inst = (style, e) => INSTS[style]()[e], play = ([style, e]) => inst(style, e);
const SOUNDS = { element: () => [t('Birdsong'), t('Campfire'), t('Valley wind'), t('Wind chimes'), t('Stream')], season: () => [t('Winter wind'), t('Soft rain'), t('Summer insects'), t('Falling leaves')] };
const polName = (yang, e) => (yang ? t('Yang {el}', { el: elName(e) }) : t('Yin {el}', { el: elName(e) }));
const listed = (a) => { try { return new Intl.ListFormat(LOCALE, { type: 'conjunction' }).format(a).replace(', and ', ' and '); } catch { return a.join(', '); } }; // no comma before "and", like the song's name
const monthName = (month) => MONTHS[Number(month.slice(5)) - 1];
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const HEAD = 30;
let audio = null, url = null; // one player for the whole app, so leaving the page doesn't cut the song
addEventListener('flowday:hush', () => audio?.pause()); // Breathe is starting with its own sound

// For Breathe (luck.js): a member's song as sound in the AudioContext a. r is the song's recipe (/api/music).
// first: what to start with, the whole song when this device has it, else its first 30 seconds; whole: in that case a promise
// of the whole song, kept on this device like any other; bells: four notes of the song's key (re mi sol la, around the octave
// Breathe's own bell uses: a fifth below each one is in the key too), to mark each breath in.
export async function songSound(a, month, r) {
  const key = `${month}|${r.seed}`, s = writeSong(r); let k = s.key; while (k < 63) k += 12; while (k > 74) k -= 12;
  const bells = [2, 4, 7, 9].map((d) => 440 * 2 ** ((k + d - 69) / 12));
  const cached = await cacheGet(key);
  if (cached) try { const bytes = await cached.arrayBuffer(); return { first: await new Promise((ok, no) => a.decodeAudioData(bytes, ok, no)), whole: null, bells }; } catch {}
  const first = await renderSong(r, { sec: Math.min(HEAD, s.length), fadeOut: false });
  return { first, whole: renderSong(r).then((buf) => { cacheSet(key, wavBlob(buf)); return buf; }), bells };
}

const GLYPH = '木火土金水';
// the label inside a coloured block: white or near-black, whichever reads better on that colour
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const inkOn = (hex) => { const l = lum(hex); return 1.05 / (l + 0.05) >= (l + 0.05) / 0.06 ? '#fff' : '#1d1a16'; };
const paint = (e) => `--c:${elColor(e)};--on:${inkOn(elColor(e))}`;

export async function pageMusic(want) {
  const p = you();
  view().innerHTML = `<div class="page music" style="${elStyle(elOf(p))}"><div class="phead"><p class="eyebrow">${BRAND()}</p><h1 class="h1">${t('Soul Music')}</h1></div><div id="sgBody">${S.me ? loading(320) : ''}</div></div>`;
  if (!S.me) {
    $('#sgBody').innerHTML = `<div class="card sg-sign"><p>${t('Your song is written from your birthday. Sign in to see it.')}</p><button class="btn" id="sgIn">${t('Sign in')}</button></div>`;
    $('#sgIn').addEventListener('click', () => needAccount(t('Your song is written from your birthday. Sign in to see it.'), 'music'));
    return;
  }
  let m;
  try { m = await api('GET', 'music' + (want ? `?m=${encodeURIComponent(want)}` : '')); } catch (x) { $('#sgBody').innerHTML = `<p class="muted">${esc(x.message)}</p>`; return; }
  if (!$('#sgBody')) return;
  const latest = m.months[0]?.month, r = m.recipe, full = m.full, song = full ? writeSong(r) : null, st = r.style, who = full ? players(r) : null;
  const season = seasonOf(m.month), poem = poemOf(m.month, r), title = `${season} · ${poem}`, mo = monthName(m.month), mg = r.guest;
  const key = `${m.month}|${r.seed}`, total = song?.length;
  const meYang = stemOf(p).polarity === 'Yang'; // "you" is your day pillar: its element, yin or yang
  const wall = full ? m.months.map((x) => `<a class="sg-tile${x.month === m.month ? ' on' : ''}" href="#/music${x.month === latest ? '' : '?m=' + x.month}" style="--m:${elColor(x.guest)}"><em aria-hidden="true">${GLYPH[x.guest]}</em><small>${monthName(x.month)} · ${polName(x.yang, x.guest)}${x.month === latest ? `<i class="sg-new">${t('New')}</i>` : ''}</small><b>${esc(seasonOf(x.month))}</b><span>${esc(poemOf(x.month, r))}</span></a>`).join('') : '';
  // one circle per element in the song, its area its share
  // (for someone who isn't a member the circles after the first are veiled: which elements they are is for members)
  const mine3 = [[r.lead, r.shares[0]], [r.second, r.shares[1]], ...(r.third === null ? [] : [[r.third, r.shares[2]]])].map(([el, x], i) => [el, x, !full && i > 0]);
  const orb = (el, share, name, cls = '', veiled = false) => (veiled
    ? `<div class="sg-orb veil" style="--d:${Math.sqrt(share).toFixed(2)}" title="${t('Hidden')}"><i><b><u>?</u></b></i><strong>${share}%</strong></div>`
    : `<div class="sg-orb${cls}" style="--d:${Math.sqrt(share).toFixed(2)};${paint(el)}" title="${esc(`${name} ${share}%`)}"><i><b>${GLYPH[el]}</b></i><strong>${share}%</strong>${name === GLYPH[el] ? '' : `<span>${name}</span>`}</div>`); // in Chinese the circle already says the element's name
  const moName = polName(r.yang, mg);
  let notes; // members: what the month's element is to you and where the name comes from. Others: what is kept back, and the way in
  if (full) {
    const inName = mine3.filter(([el]) => m.lucky.includes(el)).map(([el]) => SCENE_IN()[el]);
    const fit = m.lucky.includes(mg) ? t('{month}’s {el} is one of your lucky elements.', { month: mo, el: moName }) : r.shares[3] < 10 ? t('{month}’s {el} isn’t your best match, so it only gets {n}%.', { month: mo, el: moName, n: r.shares[3] }) : '';
    const hear = [play(who.lead), play(who.answer), ...(who.low ? [play(who.low)] : []), play(who.guest), SOUNDS.element()[r.lead], SOUNDS.season()[r.season]];
    notes = `${fit ? `<p class="sg-note">${fit}</p>` : ''}
        ${inName.length ? `<p class="sg-note">${t('The name takes {yours} from your lucky elements and “{where}” from {month}.', { yours: listed(inName), where: whereOf(m.month), month: mo })}</p>` : ''}
        <p class="sg-hear"><small>${t('You’ll hear')}</small>${hear.map((x) => `<span>${x}</span>`).join('')}</p>`;
  } else {
    const n = r.shares[1] + r.shares[2];
    notes = `<p class="sg-note">${mine3.length > 2 ? t('Two more elements are hidden. Together they make up {n}% of your song, and they’re in its name too.', { n }) : t('One more element is hidden. It makes up {n}% of your song, and it’s in its name too.', { n })}</p>
        <a class="btn block sg-reveal" href="#/plus">${t('Unlock {brand} to reveal the rest', { brand: BRAND() })}</a>`;
  }
  $('#sgBody').innerHTML = `
    <div class="card sg-player" style="${songColors(r)}">
      <div class="sg-aura" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="sg-disc"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" class="sg-track"/><circle cx="60" cy="60" r="56" class="sg-ring" pathLength="100"/></svg><img src="${art(p)}" alt=""></div>
      <p class="sg-month">${t('Your song for {month}', { month: mo })}</p>
      <h2 class="sg-title">${esc(season)}</h2>
      <p class="sg-poem">${esc(poem)}</p>
      <p class="sg-for">${t('Written only for {name}', { name: esc(p.name) })}</p>
      ${full ? `<div class="sg-ctl"><button class="sg-play" id="sgPlay" aria-label="${t('Play')}"><svg viewBox="0 0 24 24" width="28" height="28"><path class="i-play" d="M8 5.5v13l11-6.5z" fill="currentColor"/><g class="i-pause" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></g></svg></button></div>
      <div class="sg-bar" id="sgBar" role="slider" tabindex="0" aria-label="${t('Position')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="sgFill"></i></div>
      <div class="sg-times"><span id="sgNow">0:00</span><span id="sgStatus"></span><span id="sgAll">${clock(total)}</span></div>
      <a class="sg-breathe" id="sgBreathe" href="#/oracle?tab=grow&do=breathe"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="8.6" opacity=".55"/></svg>${t('Breathe with this song')}<i aria-hidden="true">›</i></a>` : `<a class="sg-unlock" href="#/plus"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h1zm2 0h6V8a3 3 0 0 0-6 0v2z" fill="currentColor"/></svg>${t('Unlock {brand} to hear it', { brand: BRAND() })}</a>
      <p class="sg-unlock-note">${t('Written from your birthday alone, about two minutes long, and a new one every month.')}</p>`}
    </div>
    <div class="sec"><div class="sec-h"><h2 class="h3">${t('Why this song is yours')}</h2></div>
      <div class="card sg-why">
        <div class="sg-me" style="${paint(m.me)}"><b${meYang ? '' : ' class="yin"'}>${GLYPH[m.me]}</b><p><strong>${t('You are {el}', { el: polName(meYang, m.me) })}<em>${esc(p.cn)} · ${esc(signName(p))}</em></strong><span>${t('Your song is written from your lucky elements, the ones that help you most, with a touch of the month.')}</span></p></div>
        <p class="sg-k">${t('What your {month} song is made of', { month: mo })}</p>
        <div class="sg-orbs" style="--max:${Math.sqrt(r.shares[0]).toFixed(2)};${[0, 1, 2, 3, 4].map((e) => `--e${e}:${elColor(e)}`).join(';')}" role="img" aria-label="${esc([...mine3.map(([el, x, veiled]) => `${veiled ? t('Hidden') : elName(el)} ${x}%`), `${mo}: ${moName} ${r.shares[3]}%`].join(', '))}">
          <div class="sg-grp"><small>${t('Your lucky elements')}</small><div>${mine3.map(([el, x, veiled]) => orb(el, x, elName(el), '', veiled)).join('')}</div></div>
          <div class="sg-grp mo"><small>${mo}</small><div>${orb(mg, r.shares[3], moName, r.yang ? '' : ' yin')}</div></div>
        </div>
        ${notes}
      </div>
      <p class="hint">${t('A new song arrives on the 1st of every month. Your lucky elements stay, but each month’s melody is written fresh, with its own instruments and pace.')}</p>
    </div>
    ${full ? `<div class="sec"><div class="sec-h"><h2 class="h3">${t('Your songs')}</h2></div><div class="sg-wall">${wall}</div></div>` : ''}`;
  if (!full && hasStore()) {
    for (const link of document.querySelectorAll('#sgBody a[href="#/plus"]')) link.onclick = e => {
      e.preventDefault();
      offer(() => pageMusic(want));
    };
  }
  if (!full) return; // nothing to play
  $('#sgBreathe').addEventListener('click', () => { store.set('calm', 'song'); store.set('calmSong', m.month); track('us_music_breathe'); }); // Breathe opens with this song chosen
  const page = $('.page.music'), btn = $('#sgPlay'), status = $('#sgStatus'), bar = $('#sgBar');
  const mine = () => audio?.dataset.key === key;
  const show = () => {
    const on = mine() && !audio.paused, cur = mine() ? audio.currentTime : 0, k = Math.min(1, cur / total);
    page.classList.toggle('on', on); btn.setAttribute('aria-label', on ? t('Pause') : t('Play'));
    $('#sgNow').textContent = clock(cur); page.style.setProperty('--p', (100 - k * 100).toFixed(2));
    $('#sgFill').style.width = (k * 100).toFixed(2) + '%'; bar.setAttribute('aria-valuenow', Math.round(k * 100));
  };
  if (mine()) show();
  const setSrc = (blob, partial) => { if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); audio.src = url; audio.dataset.key = key; audio.dataset.partial = partial ? '1' : ''; };
  const ensure = async () => {
    if (mine()) return;
    if (!audio) {
      audio = new Audio(); audio.preload = 'auto';
      // the rest of the app can show that a song is on (the way in on You spins its disc)
      ['play', 'playing', 'pause', 'ended', 'emptied'].forEach((e) => audio.addEventListener(e, () => document.documentElement.classList.toggle('song-on', !audio.paused && !!audio.dataset.key)));
      audio.addEventListener('ended', () => { if (audio.dataset.partial) { audio.dataset.waiting = '1'; const s = $('#sgStatus'); if (s) s.textContent = t('Almost there…'); } }); // the rest is still being written
    }
    audio.pause(); audio.dataset.key = '';
    audio.src = SILENCE; audio.play().catch(() => {}); // iOS lets this element play later only if it starts inside the tap
    btn.disabled = true; page.classList.add('writing'); status.textContent = t('Writing your song…');
    const cached = await cacheGet(key);
    if (cached) setSrc(cached);
    else {
      setSrc(wavBlob(await renderSong(r, { sec: Math.min(HEAD, song.length), fadeOut: false })), true);
      // the rest, written while the start plays; then swapped in at the same spot
      renderSong(r, { onProgress: (k) => { if (mine() && $('#sgStatus') === status) status.textContent = t('Writing… {n}%', { n: Math.round(k * 100) }); } }).then((buf) => {
        const b = wavBlob(buf); cacheSet(key, b);
        if (audio.dataset.key !== key) return;
        const at = audio.currentTime, go = !audio.paused || audio.dataset.waiting; audio.dataset.waiting = '';
        setSrc(b); audio.addEventListener('loadedmetadata', () => { audio.currentTime = at; if (go) audio.play().catch(() => {}); }, { once: true });
        if ($('#sgStatus') === status) status.textContent = '';
      });
    }
    btn.disabled = false; page.classList.remove('writing');
    status.textContent = audio.dataset.partial ? t('Writing… {n}%', { n: 0 }) : '';
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title, artist: p.name, album: t('Soul Music') + ' · Flow Day', artwork: [{ src: art(p), sizes: '512x512' }] });
  };
  btn.addEventListener('click', async () => {
    if (mine() && !audio.paused) { audio.pause(); return; }
    await ensure();
    try { await audio.play(); track('us_music_play', { style: st }); if (m.month === latest) store.set('songHeard', latest); } catch { status.textContent = t('Tap play once more to listen.'); }
  });
  bar.addEventListener('click', (ev) => {
    if (!mine() || !audio.duration) return;
    const b = bar.getBoundingClientRect(), at = ((ev.clientX - b.left) / b.width) * total;
    audio.currentTime = Math.max(0, Math.min(at, audio.duration - 0.2)); // the part still being written can't be reached yet
  });
  const tick = () => { if (!btn.isConnected) return; show(); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

// a tenth of a second of silence, to wake the player inside the tap
const SILENCE = (() => { const n = 3200, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 32000, true); b.setUint32(28, 64000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
  let s = ''; new Uint8Array(b.buffer).forEach((x) => { s += String.fromCharCode(x); }); return 'data:audio/wav;base64,' + btoa(s); })();

// the rendered songs, kept on this device: the last three only (each is a few megabytes)
const db = () => new Promise((ok, no) => { const q = indexedDB.open('flowday-songs', 1); q.onupgradeneeded = () => q.result.createObjectStore('songs'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
async function cacheGet(key) { try { const d = await db(); return await new Promise((ok) => { const q = d.transaction('songs').objectStore('songs').get(key); q.onsuccess = () => ok(q.result?.blob || null); q.onerror = () => ok(null); }); } catch { return null; } }
async function cacheSet(key, blob) {
  try {
    const d = await db(), st = d.transaction('songs', 'readwrite').objectStore('songs');
    st.put({ blob, at: Date.now() }, key);
    const all = await new Promise((ok) => { const q = st.getAllKeys(); q.onsuccess = () => ok(q.result); });
    const ages = await Promise.all(all.map((k) => new Promise((ok) => { const q = st.get(k); q.onsuccess = () => ok([k, q.result?.at || 0]); })));
    ages.sort((a, b) => b[1] - a[1]).slice(3).forEach(([k]) => st.delete(k));
  } catch {}
}
