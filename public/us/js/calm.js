// Background sound for Breathe, made on the fly like the other sounds (no audio files, nothing to license).
// It follows the breath: it swells for 4 seconds in, settles for 4 seconds out, and a soft bell marks each turn, so it works with your eyes closed.
// music = slow warm chords; ocean = waves that roll in and out; song = your Soul Music (music.js hands over the sound),
// which plays as it is, with the bell in the song's own key.
export const BREATH = 4; // seconds in, seconds out
const CHORDS = [[146.83, 220, 293.66, 369.99], [123.47, 185, 293.66, 440], [98, 196, 293.66, 493.88], [110, 220, 329.63, 440]]; // each one fades out under the next: D, Bm7, G, Asus: no tension anywhere
const BELLS = [587.33, 659.25, 739.99, 880]; // breathe in; breathing out answers a fifth or so lower

function noiseBuffer(a, sec, shape) {
  const n = Math.floor(a.sampleRate * sec), buf = a.createBuffer(2, n, a.sampleRate);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0, last = 0; i < n; i++) { last = shape ? Math.random() * 2 - 1 : (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = shape ? last * shape(i / n) : last * 5; } }
  if (!shape) { const f = Math.floor(a.sampleRate * 0.5); for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * Math.sqrt(k) + d[n - f + i] * Math.sqrt(1 - k); } } } // the end runs into the start: no click when it loops
  return buf;
}
// a = an AudioContext (or an OfflineAudioContext, to listen to a sample). Call tick() at least every few seconds.
// delay: seconds until the next breath in, when the sound is turned on halfway
// tuneHz: the bell's four notes while a song is the sound (see song() below), when they are already known
export function calmSound(a, kind, delay = 0, tuneHz = null) {
  const t0 = a.currentTime + 0.05 + delay, out = a.createGain(), hall = a.createConvolver(), wet = a.createGain(), limit = a.createDynamicsCompressor();
  out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(0.9, t0 + 3);
  hall.buffer = noiseBuffer(a, 3.5, (k) => Math.pow(1 - k, 3)); wet.gain.value = 0.5;
  hall.connect(wet).connect(out); out.connect(limit).connect(a.destination);
  const beds = {}; // each bed has its own volume, so switching between them is a crossfade
  const bed = (k, v) => { const g = a.createGain(); g.gain.value = k === kind ? v : 0; g.connect(out); g.connect(hall); beds[k] = { g, v }; return g; };
  const tune = a.createGain(); tune.gain.value = kind === 'song' ? 0.85 : 0; tune.connect(out); beds.song = { g: tune, v: 0.85 }; // a song brings its own room: straight out
  let now = kind, voice = null, run = 0, over = false;
  const music = bed('music', 0.5), ocean = bed('ocean', 0.34), bells = a.createGain(); bells.gain.value = kind === 'off' ? 0 : 1; bells.connect(out); bells.connect(hall);
  const warm = a.createBiquadFilter(), breathM = a.createGain(), sea = a.createBiquadFilter(), breathO = a.createGain(), waves = a.createBufferSource();
  warm.type = 'lowpass'; warm.frequency.value = 500; breathM.gain.value = 0.55; warm.connect(breathM).connect(music);
  sea.type = 'lowpass'; sea.frequency.value = 300; breathO.gain.value = 0.15; waves.buffer = noiseBuffer(a, 9.5); waves.loop = true; waves.loopEnd = 9; waves.connect(sea).connect(breathO).connect(ocean); waves.start(t0);
  const note = (hz, at, v, attack, hold, fade, to, type = 'sine', detune = 0, ring = true) => {
    const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = hz; o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v, at + attack); g.gain.setValueAtTime(v, at + attack + hold); g.gain[ring ? 'exponentialRampToValueAtTime' : 'linearRampToValueAtTime'](0.0001, at + attack + hold + fade);
    o.connect(g).connect(to); o.start(at); o.stop(at + attack + hold + fade + 0.1);
  };
  const ease = (p, from, to, at) => { p.setValueAtTime(from, at); p.linearRampToValueAtTime(to, at + BREATH); };
  const bell = (hz, at, v) => { note(hz, at, v, 0.02, 0, 3.2, bells); note(hz * 2.01, at, v * 0.22, 0.01, 0, 1.4, bells); };
  let next = 0;
  const tick = () => {
    while (t0 + next * 2 * BREATH < a.currentTime + 6) {
      const at = t0 + next * 2 * BREATH, hz = (now === 'song' && tuneHz ? tuneHz : BELLS)[[0, 2, 1, 3, 2, 0, 3, 1][next % 8]];
      ease(breathM.gain, 0.55, 1, at); ease(breathM.gain, 1, 0.55, at + BREATH); ease(warm.frequency, 500, 1100, at); ease(warm.frequency, 1100, 500, at + BREATH);
      ease(breathO.gain, 0.15, 1, at); ease(breathO.gain, 1, 0.15, at + BREATH); ease(sea.frequency, 300, 1300, at); ease(sea.frequency, 1300, 300, at + BREATH);
      bell(hz, at, 0.07); bell(hz / 1.5, at + BREATH, 0.05);
      if (next % 2 === 0) CHORDS[(next / 2) % 4].forEach((f, i) => { note(f, at, 0.11, 4, 11, 5, warm, 'triangle', -4, false); note(f, at, 0.09, 5, 10, 6, warm, 'sine', 5 + i, false); });
      next++;
    }
  };
  tick();
  const start = (buf, at, loop) => { const s = a.createBufferSource(), g = a.createGain(), now = a.currentTime; s.buffer = buf; s.loop = loop; g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(1, now + 0.4); s.connect(g).connect(tune); s.start(now, loop ? at % buf.duration : at); return { s, g }; };
  const drop = (v, sec = 0.4) => { if (!v) return; const now = a.currentTime; v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0, now, sec / 4); try { v.s.stop(now + sec + 0.2); } catch {} };
  return {
    tick,
    // The song to breathe to. first: an AudioBuffer, the whole song (it then plays round and round) or only its start;
    // whole: when first is only the start, a promise of the whole song, which takes over at the same spot.
    // hz: four notes of the song's key for the bell on each breath in (breathing out answers a fifth lower, as always).
    song(first, whole, hz) {
      const mine = ++run, began = a.currentTime; if (hz) tuneHz = hz;
      drop(voice); voice = start(first, 0, !whole);
      whole?.then((buf) => { if (mine !== run || over) return; const old = voice; voice = start(buf, a.currentTime - began, true); drop(old); }).catch(() => {});
    },
    set(k) { now = k; for (const [n, b] of Object.entries(beds)) b.g.gain.setTargetAtTime(n === k ? b.v : 0, a.currentTime, 0.5); bells.gain.setTargetAtTime(k === 'off' ? 0 : 1, a.currentTime, 0.3); },
    stop(sec = 0.6) { const now = a.currentTime; over = true; drop(voice, sec); out.gain.cancelScheduledValues(now); out.gain.setTargetAtTime(0, now, sec / 4); setTimeout(() => { try { waves.stop(); } catch {} out.disconnect(); limit.disconnect(); }, sec * 1000 + 300); },
  };
}
