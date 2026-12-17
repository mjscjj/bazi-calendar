// Soul Music: a song written from your birthday, made in the browser like the Breathe sounds (no audio files, no samples,
// nothing to license). The server hands over a recipe (/api/music); this file turns it into notes and then into sound.
// The recipe is the song's mix of the five elements, in shares that add up to 100:
//   yours, 90:      your lucky elements, the first one largest (45, 28, 17; or 55, 35 when there are two). The first plays
//                   the melody and sets the song's home note (the five old notes: do earth, re metal, mi wood, sol fire,
//                   la water), its harmony and its pace; the second accompanies, answering the melody; the third lays
//                   the ground under them.
//   this month, 10: the month's element brings a guest instrument, the season a nature sound. When that element works
//                   against you it gets 5 and yours 95 (48, 30, 17; or 60, 35). The element is yin or yang that month,
//                   and the guest plays accordingly (lively and above the melody, or soft and below it). How the month
//                   sits with you sets the mood (brighter, even, or slower and roomier), and the four weeks' scores shape
//                   the four middle sections, the best week being the high point: those two are heard, not explained.
//   new each month: the seed writes the melody and picks this month's sound: eastern (qin, bamboo flute…) or western
//                   (felt piano, strings…).
// A share is how present that element's part is in the mix.
// The song is rendered once into an audio file and played with <audio>: that keeps playing with the phone locked or on silent.
export const SR = 32000;
const PENTA = [0, 2, 4, 7, 9];
const HOME = [4, 7, 0, 2, 9]; // the home note of each element in its key: mi sol do re la
const PACE = [72, 85, 58, 62, 54]; // the beats a minute each element leans to: wood, fire, earth, metal, water
const RHYTHMS = [[[2, 2], [3, 1], [4], [2, 1, 1], [1, 2, 1]], [[1, 1, 2], [1.5, 0.5, 2], [1, 1, 1, 1], [2, 1, 1]], [[0.5, 0.5, 1, 2], [1, 0.5, 0.5, 2]]];
const Q = { maj7: [0, 4, 7, 11], maj9: [0, 4, 7, 11, 14], m7: [0, 3, 7, 10], m9: [0, 3, 7, 10, 14], add9: [0, 4, 7, 14], sus2: [0, 2, 7, 12], maj: [0, 4, 7, 12], maj6: [0, 4, 7, 9] };
const CHORDS = [ // western harmony per element, as [root in the key, chord]; soft chords only
  [[0, 'maj9'], [4, 'm7'], [5, 'add9'], [0, 'maj7']], // wood: open, hopeful
  [[7, 'sus2'], [0, 'add9'], [2, 'm7'], [7, 'maj']], // fire: bright
  [[0, 'add9'], [5, 'maj7'], [9, 'm7'], [0, 'sus2']], // earth: steady
  [[2, 'm9'], [7, 'maj6'], [5, 'maj7'], [2, 'm7']], // metal: clear
  [[9, 'm9'], [5, 'maj7'], [0, 'maj7'], [7, 'add9']], // water: soft
];
const EAST_PROG = [[0, 0, 3, 0], [0, 3, 4, 0], [0, 2, 3, 0], [0, 4, 3, 0], [0, 3, 2, 4]];

function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let rand = Math.random; // nature and noise use this; renderSong seeds it, so two renders of one song match sample for sample
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
// how strong each week is, 0–1 (flat months stay in the middle), and which week is the best
export function weekShape(weeks) {
  const lo = Math.min(...weeks), hi = Math.max(...weeks);
  return { e: weeks.map((w) => (hi - lo < 3 ? 0.5 : (w - lo) / (hi - lo))), best: weeks.indexOf(hi) };
}

// The notes, as plain data (a test can check them without sound).
// r = { lead, second, third (or null), guest (the month's element), yang (that element's side this month: 1 yang, 0 yin),
//       shares[4] for those four, seed, style, season, mood, weeks[4] }
const partsOf = (r) => [r.lead, r.second, r.third, r.guest].map((el, i) => [el, r.shares[i]]).filter(([el, x]) => el !== null && el !== undefined && x);
export function writeSong(r) {
  const R = rng(r.seed), pick = (a) => a[Math.floor(R() * a.length)];
  const west = r.style === 'west', mood = r.mood || 0, { e, best } = weekShape(r.weeks || [60, 60, 60, 60]);
  const homeMidi = 62 + Math.floor(R() * 7), key = homeMidi - HOME[r.lead], c = PENTA.indexOf(HOME[r.lead]);
  const note = (d) => key + 12 * Math.floor(d / 5) + PENTA[((d % 5) + 5) % 5];
  const pace = partsOf(r).reduce((x, [el, share]) => x + PACE[el] * share, 0) / 100; // the elements' paces, weighed by their shares
  const bpm = Math.max(56, Math.min(88, Math.round(pace + mood * 5 + R() * 4 - 2))), beat = 60 / bpm;
  const pool = mood < 0 ? RHYTHMS[0] : mood > 0 ? [...RHYTHMS[0], ...RHYTHMS[1], ...RHYTHMS[2]] : [...RHYTHMS[0], ...RHYTHMS[1]];
  const leap = r.lead < 2 ? [-3, -2, -1, -1, 1, 1, 2, 3, 0] : [-2, -1, -1, 1, 1, 2, 0]; // wood and fire leap, the others step
  const lift = mood > 0 ? 1 : mood < 0 ? -1 : 0;
  // one four-bar phrase, ending on `end`
  const phrase = (lo, hi, end) => {
    const out = []; let d = Math.round((lo + hi) / 2), at = 0;
    for (let bar = 0; bar < 4; bar++) {
      const pat = bar === 3 ? pick([[2, 2], [3, 1], [4]]) : pick(pool);
      pat.forEach((len, i) => { d = bar === 3 && i === pat.length - 1 ? end : Math.max(lo, Math.min(hi, d + pick(leap))); out.push({ at, len, d }); at += len; });
    }
    return out;
  };
  const half = (p, second) => p.filter((n) => (second ? n.at >= 8 : n.at < 8));
  const lo = c - 1 + lift, hi = c + 5 + lift;
  const P = phrase(lo, hi, c + 3), A = [...half(P), ...half(phrase(lo, hi, c), 1)];
  const Qp = phrase(lo + 2, hi + 2, c + 4), B = [...half(Qp), ...half(phrase(lo + 2, hi + 2, c + 5), 1)];
  const A2 = [...half(Qp), ...half(phrase(lo, hi, c), 1)];
  const weeks = [[P, A], [Qp, B], [P, A], [Qp, A2]];
  // harmony, one chord a bar
  const wc = CHORDS[r.lead], order = R() < 0.5 ? [0, 1, 2, 3] : [0, 2, 1, 3], ep = pick(EAST_PROG);
  const chordAt = (i) => {
    if (west) { const [root, q] = wc[order[i % 4]]; let b = key + root; while (b > 55) b -= 12; return { bass: b - 12, notes: Q[q].map((x) => b + x) }; }
    const h = c + ep[i % 4]; return { bass: note(h - 5) - 12, notes: [note(h - 5), note(h - 3), note(h - 2)] };
  };
  const lead = [], answer = [], low = [], guest = [], arp = [], bed = [];
  const intro = 2, wbars = 8, bars = intro + 4 * wbars + 2;
  // intro: the month's guest instrument opens with the first notes of the theme
  // a yang month's guest is lively: it says each note twice and later sings above the melody; a yin month's guest is
  // soft: long notes that overlap, and later it sings below the melody, a beat behind
  const yang = r.yang !== 0;
  P.slice(0, 3).forEach((n, i) => (yang ? [0, 1].forEach((k) => guest.push({ at: i * 2 + k, len: 1, midi: note(n.d), v: 0.7 - 0.12 * k })) : guest.push({ at: i * 2, len: 3, midi: note(n.d), v: 0.5 })));
  weeks.forEach(([p1, p2], w) => {
    const t0 = (intro + w * wbars) * 4, k = e[w], top = w === best, quiet = k < 0.34 && !top, v = 0.55 + 0.35 * k;
    [p1, p2].forEach((p, j) => p.forEach((n, i) => {
      if (quiet && n.len < 1 && i < p.length - 1 && R() < 0.5) return; // a low week thins the melody out
      const at = t0 + j * 16 + n.at;
      lead.push({ at, len: n.len, midi: note(n.d), v });
      if (n.len >= 2 && (w % 2 === 1 || top)) answer.push({ at: at + 1, len: n.len - 1, midi: note(n.d) - 12, v: 0.4 + 0.2 * k });
      if (top && n.len >= 1.5) guest.push(yang ? { at: at + 0.5, len: n.len - 0.5, midi: note(n.d + 2), v: 0.6 } : { at: at + 1, len: n.len - 0.5, midi: note(n.d - 2), v: 0.45 }); // the best week: the guest sings along
    }));
    for (let b = 0; b < wbars; b++) {
      const ch = chordAt(b), at = t0 + b * 4, step = top ? 0.5 : k > 0.66 ? 1 : k > 0.33 ? 2 : 4, pat = top ? [0, 1, 2, 3, 2, 1, 3, 2] : [0, 2, 1, 3];
      if (r.third !== null) low.push({ at, len: 4, midi: ch.notes[1] + 12, v: 0.4 + 0.2 * k }); // the third element: one long note a bar, inside the harmony
      for (let s = 0, i = 0; s < 4; s += step, i++) arp.push({ at: at + s, len: step, midi: ch.notes[pat[i % pat.length] % ch.notes.length] + 12, v: 0.3 + 0.25 * k });
    }
  });
  for (let b = 0; b < bars; b++) { const inner = b >= intro && b < bars - 2, ch = inner ? chordAt(b - intro) : chordAt(0); bed.push({ at: b * 4, len: 4, ...ch, v: inner ? 0.6 + 0.4 * e[Math.floor((b - intro) / wbars)] : 0.8 }); }
  // outro: home, the lead and the guest together
  const end = (bars - 2) * 4; lead.push({ at: end, len: 8, midi: note(c + 5), v: 0.5 }); guest.push({ at: end + 2, len: 6, midi: note(yang ? c + 7 : c + 2), v: yang ? 0.5 : 0.42 });
  // where each part starts, in seconds: intro, week 1–4, outro, end
  const marks = [0, ...[0, 1, 2, 3, 4].map((w) => (intro + w * wbars) * 4 * beat), bars * 4 * beat + 5];
  return { bpm, beat, key, bars, length: bars * 4 * beat + 5, marks, best, e, lead, answer, low, guest, arp, bed };
}

// ---------- sound ----------
function noise(a, sec) { const n = Math.floor(a.sampleRate * sec), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = rand() * 2 - 1; return b; }
function env(a, g, at, v, attack, hold, fade) { g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v, at + attack); g.gain.setValueAtTime(v, at + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + fade); return at + attack + hold + fade; }
function osc(a, type, f, at, end, to, detune = 0) { const o = a.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.connect(to); o.start(at); o.stop(end + 0.05); return o; }
function filt(a, type, f, q = 0.7) { const x = a.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }
function hiss(a, at, sec, to) { const s = a.createBufferSource(); s.buffer = a.__noise; s.loop = true; s.connect(to); s.start(at, rand() * 3); s.stop(at + sec + 0.1); return s; }
function breath(a, f, at, v, sec, to) { const bp = filt(a, 'bandpass', f, 2), g = a.createGain(); env(a, g, at, v, 0.03, 0, sec); bp.connect(g).connect(to); hiss(a, at, sec, bp); }
function vibrato(a, at, end, sec, cents, ...oscs) { const l = a.createOscillator(), g = a.createGain(); l.frequency.value = 5.3; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(sec > 0.6 ? cents : 0, at + Math.min(0.6, sec)); l.connect(g); oscs.forEach((o) => g.connect(o.detune)); l.start(at); l.stop(end); }
const bowed = (lp, oct) => (a, n, at, sec, to) => { const f = hz(n.midi + oct), g = a.createGain(); g.connect(filt(a, 'lowpass', lp)).connect(to); const end = env(a, g, at, 0.1 * n.v, 0.14, Math.max(0, sec - 0.2), 0.4); vibrato(a, at, end, sec, 9, osc(a, 'sawtooth', f, at, end, g), osc(a, 'sawtooth', f, at, end, g, 6)); };
const EAST = [
  // wood: bamboo flute, breathy with a little vibrato
  (a, n, at, sec, to) => { const g = a.createGain(); g.connect(filt(a, 'lowpass', 2800)).connect(to); const end = env(a, g, at, 0.2 * n.v, 0.07, Math.max(0, sec - 0.2), 0.35); vibrato(a, at, end, sec, 7, osc(a, 'sine', hz(n.midi), at, end, g), osc(a, 'triangle', hz(n.midi), at, end, g, 3)); breath(a, hz(n.midi) * 2, at, 0.05 * n.v, 0.12, to); },
  // fire: plucked strings, a short tremolo on long notes
  (a, n, at, sec, to) => { const f = hz(n.midi), hits = sec >= 2 ? Math.floor(sec / 0.25) : 1; for (let i = 0; i < hits; i++) { const t = at + i * 0.25, g = a.createGain(), x = filt(a, 'lowpass', f * 8); x.frequency.setValueAtTime(f * 8, t); x.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.8); g.connect(x).connect(to); const end = env(a, g, t, (i ? 0.45 * (1 - i / hits) : 1) * 0.2 * n.v, 0.004, 0, i === hits - 1 ? 1.8 : 0.3); osc(a, 'sawtooth', f, t, end, g); osc(a, 'triangle', f * 2, t, end, g, 4); } },
  // earth: clay flute (xun), low, round and breathy
  (a, n, at, sec, to) => { const g = a.createGain(); g.connect(filt(a, 'lowpass', 1300)).connect(to); const f = hz(n.midi - 12), end = env(a, g, at, 0.3 * n.v, 0.12, Math.max(0, sec - 0.3), 0.45); osc(a, 'sine', f, at, end, g); const h = a.createGain(); h.gain.value = 0.15; h.connect(g); osc(a, 'sine', f * 3, at, end, h); breath(a, f * 3, at, 0.07 * n.v, 0.25, to); },
  // metal: bells, inharmonic partials that ring out
  (a, n, at, sec, to) => { const f = hz(n.midi); [[1, 1, 2.6], [2.76, 0.35, 1.2], [5.4, 0.15, 0.6], [0.5, 0.25, 3]].forEach(([k, v, d]) => { const g = a.createGain(); g.connect(to); osc(a, 'sine', f * k, at, env(a, g, at, 0.14 * v * n.v, 0.005, 0, d + sec * 0.3), g); }); },
  // water: qin, a soft pluck that bends into the note, with its harmonic over it
  (a, n, at, sec, to) => { const f = hz(n.midi), g = a.createGain(); g.connect(to); const o = osc(a, 'triangle', f, at, env(a, g, at, 0.24 * n.v, 0.006, 0, 2.2 + sec * 0.3), g); o.detune.setValueAtTime(-40, at); o.detune.linearRampToValueAtTime(0, at + 0.09); const h = a.createGain(); h.connect(to); osc(a, 'sine', f * 2, at, env(a, h, at, 0.07 * n.v, 0.004, 0, 1.4), h); },
];
const WEST = [
  // wood: flute
  (a, n, at, sec, to) => { const g = a.createGain(); g.connect(filt(a, 'lowpass', 3200)).connect(to); const end = env(a, g, at, 0.19 * n.v, 0.06, Math.max(0, sec - 0.2), 0.3); vibrato(a, at, end, sec, 6, osc(a, 'sine', hz(n.midi), at, end, g), osc(a, 'sine', hz(n.midi) * 2, at, end, g)); breath(a, hz(n.midi) * 3, at, 0.025 * n.v, 0.1, to); },
  // fire: violin
  bowed(2600, 0),
  // earth: cello, an octave down
  bowed(1400, -12),
  // metal: celesta, a bright clean chime
  (a, n, at, sec, to) => { const f = hz(n.midi + 12); [[1, 1, 1.6], [2, 0.3, 0.8], [4, 0.12, 0.35]].forEach(([k, v, d]) => { const g = a.createGain(); g.connect(to); osc(a, 'sine', f * k, at, env(a, g, at, 0.13 * v * n.v, 0.003, 0, d), g); }); },
  // water: felt piano, soft attack, warm decay
  (a, n, at, sec, to) => { const f = hz(n.midi), g = a.createGain(), x = filt(a, 'lowpass', 1600); x.frequency.setValueAtTime(2200, at); x.frequency.exponentialRampToValueAtTime(700, at + 1.5); g.connect(x).connect(to); const end = env(a, g, at, 0.26 * n.v, 0.01, 0, 2.4 + sec * 0.2); osc(a, 'triangle', f, at, end, g); osc(a, 'sine', f, at, end, g, 4); osc(a, 'sine', f * 2, at, end, g, -3); },
];
// the running figure under the melody is plucked or struck: the second element's own instrument when it is one, else piano or qin
const ARP = { east: [4, 1, 4, 3, 4], west: [4, 4, 4, 3, 4] };
// Who plays what, as [style, element]: the melody (first lucky element), the answer (second), the ground (third, if any),
// the month's guest and the running figure. The guest is the month's element in the song's own sound, unless that
// instrument is already playing: then it comes from the other sound world (a qin visiting a western song, say).
export function players(r) {
  const s = r.style === 'west' ? 'west' : 'east', other = s === 'west' ? 'east' : 'west';
  const arp = [ARP[s][r.second], ...(s === 'west' ? [4, 3] : [4, 1, 3])].find((e) => e !== r.lead);
  return { lead: [s, r.lead], answer: [s, r.second], low: r.third === null ? null : [s, r.third], guest: [[r.lead, r.second, r.third].includes(r.guest) ? other : s, r.guest], arp: [s, arp] };
}
// ---------- nature, all made from noise and tones ----------
const NATURE = {
  birds(a, to, len, v, later) { for (let t = 1 + rand() * 2; t < len - 1; t += 2.5 + rand() * 4) later(t, (t) => { const n = 2 + Math.floor(rand() * 3), f0 = 2400 + rand() * 1600; for (let i = 0; i < n; i++) { const at = t + i * 0.14, o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f0 * (1.3 + rand() * 0.4), at + 0.08); o.connect(g).connect(to); env(a, g, at, 0.05 * v, 0.01, 0.03, 0.05); o.start(at); o.stop(at + 0.12); } }); },
  fire(a, to, len, v, later) { const lp = filt(a, 'lowpass', 180), r = a.createGain(); r.gain.value = 0.25 * v; hiss(a, 0, len, lp); lp.connect(r).connect(to); const bp = filt(a, 'bandpass', 3000, 1.5); bp.connect(to); for (let t = 0.2; t < len; t += 0.1 + rand() * 0.5) { const k = rand(); later(t, (t) => { const g = a.createGain(); env(a, g, t, (0.1 + k * 0.2) * v, 0.001, 0, 0.012 + k * 0.02); g.connect(bp); hiss(a, t, 0.05, g); }); } },
  valley(a, to, len, v) { const bp = filt(a, 'bandpass', 300, 1.1), g = a.createGain(); g.gain.value = 0.5 * v; hiss(a, 0, len, bp); bp.connect(g).connect(to); for (let t = 0; t < len; t += 6) { bp.frequency.linearRampToValueAtTime(220 + rand() * 260, t + 6); g.gain.linearRampToValueAtTime((0.25 + rand() * 0.4) * v, t + 6); } },
  chimes(a, to, len, v, later) { for (let t = 1.5; t < len - 1; t += 2 + rand() * 4) { const f = hz(84 + PENTA[Math.floor(rand() * 5)]); later(t, (t) => [[1, 1, 2.4], [2.76, 0.3, 0.9]].forEach(([k, x, d]) => { const g = a.createGain(); g.connect(to); osc(a, 'sine', f * k, t, env(a, g, t, 0.05 * x * v, 0.003, 0, d), g); })); } },
  stream(a, to, len, v) { const bp = filt(a, 'bandpass', 900, 0.7), g = a.createGain(); g.gain.value = 0.22 * v; hiss(a, 0, len, bp); bp.connect(g).connect(to); const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = 0.13; lg.gain.value = 300; l.connect(lg).connect(bp.frequency); l.start(0); l.stop(len); },
  wind(a, to, len, v) { const bp = filt(a, 'bandpass', 600, 1.4), g = a.createGain(); g.gain.value = 0.3 * v; hiss(a, 0, len, bp); bp.connect(g).connect(to); for (let t = 0; t < len; t += 5) { bp.frequency.linearRampToValueAtTime(400 + rand() * 700, t + 5); g.gain.linearRampToValueAtTime((0.12 + rand() * 0.35) * v, t + 5); } },
  rain(a, to, len, v, later) { const hp = filt(a, 'highpass', 1800), g = a.createGain(); g.gain.value = 0.06 * v; hiss(a, 0, len, hp); hp.connect(g).connect(to); for (let t = 0.1; t < len; t += 0.08 + rand() * 0.5) { const f = 1800 + rand() * 2200; later(t, (t) => { const pg = a.createGain(); pg.connect(to); osc(a, 'sine', f, t, env(a, pg, t, 0.025 * v, 0.001, 0, 0.03), pg); }); } },
  insects(a, to, len, v) { const o = a.createOscillator(), g = a.createGain(), am = a.createOscillator(), amg = a.createGain(), pulse = a.createOscillator(), pg = a.createGain(), out = a.createGain(), lv = a.createGain(); o.frequency.value = 4300; am.type = 'square'; am.frequency.value = 26; amg.gain.value = 0.5; g.gain.value = 0.5; am.connect(amg).connect(g.gain); pulse.type = 'square'; pulse.frequency.value = 0.7; pg.gain.value = 0.5; out.gain.value = 0.5; pulse.connect(pg).connect(out.gain); lv.gain.value = 0.02 * v; o.connect(g).connect(out).connect(lv).connect(to); [o, am, pulse].forEach((x) => { x.start(0); x.stop(len); }); },
  leaves(a, to, len, v) { const hp = filt(a, 'highpass', 2600), g = a.createGain(); g.gain.value = 0; hiss(a, 0, len, hp); hp.connect(g).connect(to); for (let t = 0; t < len; t += 3) g.gain.linearRampToValueAtTime(rand() < 0.4 ? (0.04 + rand() * 0.06) * v : 0.005, t + 3); },
};
export const NATURE_OF = { element: ['birds', 'fire', 'valley', 'chimes', 'stream'], season: ['wind', 'rain', 'insects', 'leaves'] };

// Render the song (or the part from `from` seconds, `sec` long) into an AudioBuffer. Needs OfflineAudioContext.
// onProgress(0–1) is called as it goes. fadeOut: false renders the start of the song exactly as the whole render will
// (to play it at once while the rest is being written).
export async function renderSong(r, { from = 0, sec, onProgress, fadeOut = true } = {}) {
  rand = rng(r.seed ^ 0x5bd1e995);
  const s = writeSong(r), len = Math.min(sec ?? s.length, s.length - from), fade = sec ? 3 : 6, west = r.style === 'west';
  const a = new OfflineAudioContext(2, Math.ceil(SR * len), SR); a.__noise = noise(a, 4);
  const share = [0, 0, 0, 0, 0]; partsOf(r).forEach(([el, x]) => { share[el] += x; });
  const w = share.map((x) => x / Math.max(...share)), level = (i) => Math.min(1, 0.36 + 1.42 * r.shares[i] / 100); // each element in the song, 0–1; how loud a part of that share sits
  const out = a.createGain(), limit = a.createDynamicsCompressor(), hall = a.createConvolver(), wet = a.createGain();
  out.gain.setValueAtTime(0.0001, 0); out.gain.linearRampToValueAtTime(1, from ? 0.4 : 2.5); if (fadeOut) { out.gain.setValueAtTime(1, Math.max(0, len - fade)); out.gain.linearRampToValueAtTime(0.0001, len); }
  // room: water and metal ring longer, fire and earth sit closer
  const room = 1.8 + 1.4 * Math.max(w[4], w[3]) - 0.4 * Math.max(w[1], w[2]);
  const ir = a.createBuffer(2, Math.floor(SR * room), SR); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (rand() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
  hall.buffer = ir; wet.gain.value = 0.4; hall.connect(wet).connect(out); out.connect(limit).connect(a.destination);
  const bus = (v, pan = 0, rev = 1) => { const g = a.createGain(), p = a.createStereoPanner(); g.gain.value = v; p.pan.value = pan; g.connect(p).connect(out); const send = a.createGain(); send.gain.value = rev; p.connect(send).connect(hall); return g; };
  const leadBus = bus(level(0), -0.06), ansBus = bus(level(1), 0.32), lowBus = bus(level(2), 0.1, 1.1), guestBus = bus(level(3), -0.3, 1.2), arpBus = bus(0.9 * level(1), 0.15), natBus = bus(r.mood < 0 ? 1.25 : 1, 0, 0.3);
  const echo = a.createDelay(2), fb = a.createGain(), eg = a.createGain(); echo.delayTime.value = s.beat * 0.75; fb.gain.value = 0.2; eg.gain.value = 0.22; leadBus.connect(echo); echo.connect(fb).connect(echo); echo.connect(eg).connect(ansBus);
  const padLp = filt(a, 'lowpass', (west ? 900 : 500) + 700 * w[1] + (r.mood > 0 ? 300 : r.mood < 0 ? -150 : 0)); padLp.connect(bus(0.8 * (0.6 + 0.4 * w[2]), 0, 1.2));
  const bassBus = bus(0.5 * (0.6 + 0.4 * w[2]), 0, 0.3);
  const time = (beats) => beats * s.beat - from, live = (at, dur) => at + dur > -0.05 && at < len;
  const jobs = [], later = (at, fn) => jobs.push([Math.max(0, at), fn]);
  for (const b of s.bed) {
    const at = time(b.at), dur = b.len * s.beat; if (!live(at, dur + 2)) continue;
    later(at, (t) => {
    b.notes.slice(0, 4).forEach((m, i) => { const g = a.createGain(); g.connect(padLp); const end = env(a, g, t, 0.055 * b.v, 1.2, dur - 0.6, 1.8); if (west) { osc(a, 'sawtooth', hz(m), t, end, g, -6 + i * 4); osc(a, 'sawtooth', hz(m), t, end, g, 7 - i * 3); } else { osc(a, 'triangle', hz(m), t, end, g, -4 + i * 3); osc(a, 'sine', hz(m), t, end, g, 5); } });
    const g = a.createGain(); g.connect(bassBus); osc(a, 'sine', hz(b.bass), t, env(a, g, t, 0.2, 0.4, dur - 0.5, 1.4), g);
    });
  }
  const who = players(r), sound = ([st, e]) => (st === 'west' ? WEST : EAST)[e], play = (fn, list, to) => { for (const n of list) { const at = time(n.at), dur = n.len * s.beat; if (at >= 0 && live(at, dur)) later(at, () => fn(a, n, at, dur, to)); } };
  play(sound(who.lead), s.lead, leadBus);
  play(sound(who.answer), s.answer, ansBus);
  if (who.low) play(sound(who.low), s.low, lowBus);
  play(sound(who.guest), s.guest, guestBus);
  play(sound(who.arp), s.arp, arpBus);
  // nature: one sound for your first lucky element, one for the season
  // (each part draws from its own random stream, so the first 30 seconds come out the same however long the render is)
  rand = rng(r.seed ^ 1); NATURE[NATURE_OF.element[r.lead]](a, natBus, len, 0.6 + 0.4 * w[r.lead], later);
  rand = rng(r.seed ^ 2); NATURE[NATURE_OF.season[r.season]](a, natBus, len, 0.8, later);
  rand = rng(r.seed ^ 3);
  // Notes are made just before they sound: a node joins the graph (and costs time) from the moment it's made, so making
  // them all at the start would make a long song very slow to render. Every second we stop and make the next 2 seconds' notes.
  jobs.sort((x, y) => x[0] - y[0]);
  let next = 0;
  const upTo = (t) => { while (next < jobs.length && jobs[next][0] < t) { const [at, fn] = jobs[next++]; fn(at); } };
  upTo(2);
  for (let t = 1; t < len; t++) a.suspend(t).then(() => { upTo(t + 2); if (onProgress && t % 2 === 0) onProgress(t / len); a.resume(); });
  return a.startRendering();
}

// AudioBuffer → a 16-bit WAV Blob, for <audio>
export function wavBlob(buf) {
  const n = buf.length, ch = buf.numberOfChannels, d = new DataView(new ArrayBuffer(44 + n * ch * 2)), w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); d.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, ch, true); d.setUint32(24, buf.sampleRate, true); d.setUint32(28, buf.sampleRate * ch * 2, true); d.setUint16(32, ch * 2, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) d.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true);
  return new Blob([d.buffer], { type: 'audio/wav' });
}
