// Marrow Road — procedural Web Audio: layered SFX + a warm folk loop.
// Plain ES module, no DOM access (Web Audio only). Contract: design/contract.md §AUDIO.
//
// Buses: sfx ≈ −12 dBFS → master safety compressor (−3 dBFS, 8:1) → destination,
// music ≈ −20 dBFS. Repeated names are rate-limited (≤ 1 per 40 ms, hit ≤ 6 voices).
// Pitch varies ±5 % per trigger. Music is a look-ahead scheduler (25 ms timer, 0.1 s
// horizon) over an 8-bar, 100 BPM C-major loop; level 2 adds counter-melody + kick/snare,
// level 3 adds a low drone + 16th hats. Offline contexts get the loop scheduled up front.

export const SOUND_NAMES = [
  'ui_click', 'ui_hover', 'ui_deny', 'menu_open', 'menu_close',
  'build', 'upgrade', 'specialize', 'sell',
  'fire_pea', 'fire_snipe', 'fire_lantern', 'fire_chain', 'fire_mortar', 'crow',
  'guard_hit', 'guard_down', 'hit', 'hit_armour',
  'pop', 'crack', 'surface', 'leak', 'coin',
  'wave_horn', 'wave_clear', 'cast_downpour', 'cast_hands',
  'intro', 'boss', 'star', 'victory', 'defeat'
];

const SFX_GAIN = 0.251;   // ≈ −12 dBFS
const MUSIC_GAIN = 0.11;  // ≈ −20 dBFS
const RATE_LIMIT = 0.04;  // seconds between two voices of the same name
const HIT_CAP = 6;        // simultaneous-ish 'hit' voices
const HIT_WINDOW = 0.6;

const BPM = 100;
const BEAT = 60 / BPM;
const STEP = BEAT / 4;    // 16th note, 0.15 s
const BAR = BEAT * 4;     // 2.4 s
const BARS = 8;
const LOOP_STEPS = BARS * 16;
const LOOKAHEAD = 0.1;
const SCHED_MS = 25;

// One major-scale step per chain link, capped at two octaves.
const CHAIN_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];

// 8-bar folk progression in C major: C G Am F C G F G.
const CHORDS = [
  { root: 48, tones: [60, 64, 67] },
  { root: 43, tones: [59, 62, 67] },
  { root: 45, tones: [57, 60, 64] },
  { root: 41, tones: [57, 60, 65] },
  { root: 48, tones: [60, 64, 67] },
  { root: 43, tones: [59, 62, 67] },
  { root: 41, tones: [57, 60, 65] },
  { root: 43, tones: [59, 62, 67] }
];

// Marimba melody, 8 eighth notes per bar.
const MELODY = [
  [72, 76, 79, 76, 72, 74, 76, 79],
  [74, 71, 67, 71, 74, 76, 74, 71],
  [69, 72, 76, 72, 69, 71, 72, 76],
  [77, 76, 74, 72, 74, 72, 69, 72],
  [72, 76, 79, 79, 76, 74, 72, 74],
  [74, 79, 83, 79, 74, 76, 74, 71],
  [72, 74, 76, 77, 76, 74, 72, 69],
  [71, 74, 74, 71, 74, 76, 79, 79]
];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
const vary = (f, amt = 0.05) => f * (1 + (Math.random() * 2 - 1) * amt);

export function createAudio({ context } = {}) {
  let ctx = context || null;
  let unlocked = !!ctx;
  let mutedFlag = false;
  let paused = false;
  let graphReady = false;

  let comp = null;
  let master = null;
  let sfxBus = null;
  let musicBus = null;
  let musicFade = null;
  let noiseBuf = null;

  let musicLevel = 0;
  let musicActive = false;
  let musicTimer = null;
  let musicStep = 0;
  let musicNext = 0;
  const musicNodes = new Set();
  let droneChain = [];

  const samples = new Map();
  const pendingSamples = new Map();
  const lastPlayed = new Map();
  let hitTimes = [];

  const isOffline = () => !!ctx && typeof ctx.startRendering === 'function';

  // ---------------------------------------------------------------- graph

  function makeNoise() {
    const len = Math.max(1, Math.floor(ctx.sampleRate * 2));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let s = 0x9e3779b9;
    for (let i = 0; i < len; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      data[i] = ((s >>> 0) / 0xffffffff) * 2 - 1;
    }
    return buf;
  }

  function ensureGraph() {
    if (graphReady) return true;
    if (!ctx) return false;
    try {
      // Master safety limiter: transparent at our mix levels, hard above −3 dBFS.
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -3;
      comp.knee.value = 0;
      comp.ratio.value = 8;
      comp.attack.value = 0.003;
      comp.release.value = 0.012;

      master = ctx.createGain();
      master.gain.value = 0.95;
      comp.connect(master);
      master.connect(ctx.destination);

      sfxBus = ctx.createGain();
      sfxBus.gain.value = mutedFlag ? 0 : SFX_GAIN;
      sfxBus.connect(comp);

      musicBus = ctx.createGain();
      musicBus.gain.value = MUSIC_GAIN;
      musicFade = ctx.createGain();
      musicFade.gain.value = 0;
      musicBus.connect(musicFade);
      musicFade.connect(comp);

      noiseBuf = makeNoise();
      graphReady = true;
    } catch (err) {
      graphReady = false;
    }
    return graphReady;
  }

  function outNode(node, pan, bus) {
    const target = bus || sfxBus;
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      node.connect(p);
      p.connect(target);
    } else {
      node.connect(target);
    }
  }

  function track(node) {
    musicNodes.add(node);
    node.onended = () => musicNodes.delete(node);
  }

  // ---------------------------------------------------------------- voices

  function tone(t, dur, freq, o = {}) {
    if (!ctx) return null;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (o.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, o.slideTo),
        t + Math.max(0.005, o.slideTime || dur)
      );
    }

    const g = ctx.createGain();
    const gain = Math.max(0.0002, o.gain ?? 0.2);
    const attack = Math.min(Math.max(o.attack ?? 0.004, 0.001), Math.max(dur * 0.8, 0.002));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    let tail = osc;
    if (o.filterType) {
      const f = ctx.createBiquadFilter();
      f.type = o.filterType;
      f.frequency.setValueAtTime(Math.max(30, o.filterFreq || 1000), t);
      f.Q.value = o.filterQ ?? 1;
      osc.connect(f);
      tail = f;
    }
    tail.connect(g);
    outNode(g, o.pan || 0, o.bus || sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    if (o.track) track(osc);
    return osc;
  }

  function noise(t, dur, o = {}) {
    if (!ctx) return null;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(Math.max(30, o.freq || 900), t);
    if (o.sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.sweepTo), t + dur);
    f.Q.value = o.q ?? 1;

    const g = ctx.createGain();
    const gain = Math.max(0.0002, o.gain ?? 0.2);
    const attack = Math.min(Math.max(o.attack ?? 0.003, 0.001), Math.max(dur * 0.8, 0.002));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(f);
    f.connect(g);
    outNode(g, o.pan || 0, o.bus || sfxBus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.03);
    if (o.track) track(src);
    return src;
  }

  function chime(t, midi, dur, gain, o = {}) {
    const f = vary(midiToFreq(midi), 0.004);
    const bus = o.bus || sfxBus;
    tone(t, dur, f, { type: 'sine', gain, attack: 0.002, bus, pan: o.pan, track: o.track });
    tone(t, dur * 0.62, f * 2.76, { type: 'sine', gain: gain * 0.16, attack: 0.002, bus, pan: o.pan, track: o.track });
    tone(t, dur * 0.4, f * 5.4, { type: 'sine', gain: gain * 0.05, attack: 0.002, bus, pan: o.pan, track: o.track });
  }

  function pluck(t, midi, dur, gain, o = {}) {
    const f = vary(midiToFreq(midi), 0.003);
    const bus = o.bus || sfxBus;
    tone(t, dur, f, { type: 'sine', gain, attack: 0.003, bus, pan: o.pan, track: o.track });
    tone(t, dur * 0.45, f * 4, { type: 'sine', gain: gain * 0.16, attack: 0.002, bus, pan: o.pan, track: o.track });
    noise(t, Math.min(0.025, dur * 0.25), {
      gain: gain * 0.1, type: 'highpass', freq: 3200, attack: 0.001, bus, pan: o.pan, track: o.track
    });
  }

  function horn(t, dur, midi, gain, o = {}) {
    const f = vary(midiToFreq(midi), 0.004);
    const bus = o.bus || sfxBus;
    const attack = o.attack ?? 0.05;
    tone(t, dur, f, {
      type: 'sawtooth', gain, attack,
      filterType: 'lowpass', filterFreq: o.cut ?? 1050, filterQ: 1.4,
      bus, pan: o.pan, track: o.track
    });
    tone(t, dur, f, { type: 'triangle', gain: gain * 0.7, attack, bus, pan: o.pan, track: o.track });
    tone(t + 0.01, dur * 0.95, f * 1.5, { type: 'sine', gain: gain * 0.2, attack: attack * 1.2, bus, pan: o.pan, track: o.track });
  }

  // ---------------------------------------------------------------- music voices

  function bass(t, midi, gain) {
    const f = vary(midiToFreq(midi), 0.004);
    tone(t, 0.55, f, {
      type: 'triangle', gain, attack: 0.006,
      filterType: 'lowpass', filterFreq: 420, filterQ: 0.9,
      bus: musicBus, track: true
    });
    tone(t, 0.3, f * 2, { type: 'sine', gain: gain * 0.25, attack: 0.004, bus: musicBus, track: true });
  }

  function kick(t) {
    tone(t, 0.22, 105, {
      type: 'sine', gain: 0.42, attack: 0.002,
      slideTo: 44, slideTime: 0.16, bus: musicBus, track: true
    });
    noise(t, 0.04, { gain: 0.07, type: 'lowpass', freq: 260, bus: musicBus, track: true });
  }

  function snare(t) {
    noise(t, 0.12, { gain: 0.09, type: 'bandpass', freq: 1900, q: 0.7, bus: musicBus, track: true });
    tone(t, 0.07, 190, { type: 'triangle', gain: 0.06, attack: 0.001, bus: musicBus, track: true });
  }

  function shaker(t, accent) {
    noise(t, accent ? 0.07 : 0.05, {
      gain: accent ? 0.055 : 0.035, type: 'highpass', freq: 5200, q: 0.7,
      attack: 0.002, bus: musicBus, track: true
    });
  }

  function hat(t) {
    noise(t, 0.03, { gain: 0.028, type: 'highpass', freq: 8200, q: 0.8, attack: 0.001, bus: musicBus, track: true });
  }

  function counter(t, midi) {
    const f = vary(midiToFreq(midi), 0.003);
    tone(t, 0.65, f, {
      type: 'triangle', gain: 0.09, attack: 0.02,
      filterType: 'lowpass', filterFreq: 900, bus: musicBus, track: true
    });
    tone(t, 0.5, f * 2, { type: 'sine', gain: 0.02, attack: 0.01, bus: musicBus, track: true });
  }

  function startDrone(t) {
    if (!ctx || !graphReady) return;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 240;
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13, t + 1.4);
    for (const [midi, amp] of [[36, 1], [43, 0.55]]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);
      const og = ctx.createGain();
      og.gain.value = amp;
      osc.connect(og);
      og.connect(lp);
      osc.start(t);
      track(osc);
    }
    lp.connect(g);
    g.connect(musicBus);
    droneChain.push(lp, g);
  }

  // ---------------------------------------------------------------- sfx table

  const SYNTHS = {
    ui_click(t, o) {
      tone(t, 0.055, vary(1500, 0.04), {
        type: 'sine', gain: 0.22, attack: 0.001,
        slideTo: 880, slideTime: 0.05, bus: o.bus, pan: o.pan
      });
      noise(t, 0.018, { gain: 0.09, type: 'highpass', freq: 3200, attack: 0.001, bus: o.bus, pan: o.pan });
    },

    ui_hover(t, o) {
      tone(t, 0.035, vary(1250, 0.03), { type: 'sine', gain: 0.15, attack: 0.002, bus: o.bus, pan: o.pan });
      noise(t, 0.012, { gain: 0.04, type: 'highpass', freq: 4200, attack: 0.001, bus: o.bus, pan: o.pan });
    },

    ui_deny(t, o) {
      tone(t, 0.1, vary(230, 0.02), {
        type: 'triangle', gain: 0.3, attack: 0.003,
        slideTo: 165, slideTime: 0.09,
        filterType: 'lowpass', filterFreq: 900, bus: o.bus, pan: o.pan
      });
      tone(t + 0.025, 0.09, vary(190, 0.02), { type: 'triangle', gain: 0.15, attack: 0.004, bus: o.bus, pan: o.pan });
    },

    menu_open(t, o) {
      pluck(t, 67, 0.18, 0.16, o);
      pluck(t + 0.09, 72, 0.3, 0.18, o);
    },

    menu_close(t, o) {
      pluck(t, 72, 0.14, 0.16, o);
      pluck(t + 0.08, 65, 0.28, 0.17, o);
    },

    build(t, o) {
      tone(t, 0.13, vary(150, 0.05), {
        type: 'sine', gain: 0.42, attack: 0.002,
        slideTo: 78, slideTime: 0.11, bus: o.bus, pan: o.pan
      });
      noise(t, 0.055, { gain: 0.16, type: 'bandpass', freq: 720, q: 1.4, bus: o.bus, pan: o.pan });
      pluck(t + 0.1, 60, 0.28, 0.15, o);
      pluck(t + 0.18, 67, 0.4, 0.16, o);
    },

    upgrade(t, o) {
      pluck(t, 64, 0.32, 0.2, o);
      pluck(t + 0.12, 69, 0.5, 0.22, o);
      chime(t + 0.26, 88, 0.5, 0.06, o);
    },

    specialize(t, o) {
      pluck(t, 67, 0.3, 0.18, o);
      pluck(t + 0.11, 72, 0.35, 0.2, o);
      pluck(t + 0.22, 76, 0.55, 0.22, o);
      chime(t + 0.3, 91, 0.7, 0.05, o);
    },

    sell(t, o) {
      chime(t, 88, 0.3, 0.14, o);
      chime(t + 0.07, 84, 0.32, 0.12, o);
      chime(t + 0.14, 79, 0.4, 0.1, o);
      noise(t, 0.02, { gain: 0.05, type: 'highpass', freq: 5200, bus: o.bus, pan: o.pan });
    },

    fire_pea(t, o) {
      tone(t, 0.11, vary(210, 0.06), {
        type: 'sine', gain: 0.42, attack: 0.002,
        slideTo: 96, slideTime: 0.095, bus: o.bus, pan: o.pan
      });
      noise(t, 0.04, { gain: 0.12, type: 'lowpass', freq: 900, attack: 0.002, bus: o.bus, pan: o.pan });
    },

    fire_snipe(t, o) {
      const f = vary(430, 0.04);
      tone(t, 0.2, f, {
        type: 'triangle', gain: 0.3, attack: 0.002,
        slideTo: 170, slideTime: 0.17, bus: o.bus, pan: o.pan
      });
      noise(t, 0.04, {
        gain: 0.14, type: 'bandpass', freq: 1500, q: 3, sweepTo: 700,
        bus: o.bus, pan: o.pan
      });
      tone(t, 0.3, f * 2.6, { type: 'sine', gain: 0.08, attack: 0.002, bus: o.bus, pan: o.pan });
    },

    fire_lantern(t, o) {
      chime(t, 88, 0.65, 0.13, o);
      chime(t + 0.02, 95, 0.5, 0.05, o);
      noise(t, 0.03, { gain: 0.03, type: 'highpass', freq: 6000, bus: o.bus, pan: o.pan });
    },

    fire_chain(t, o) {
      const notes = [79, 83, 86, 91];
      for (let i = 0; i < notes.length; i++) chime(t + i * 0.05, notes[i], 0.42, 0.085 - i * 0.012, o);
    },

    fire_mortar(t, o) {
      tone(t, 0.26, vary(145, 0.05), {
        type: 'sine', gain: 0.46, attack: 0.003,
        slideTo: 64, slideTime: 0.22, bus: o.bus, pan: o.pan
      });
      tone(t + 0.01, 0.16, 330, {
        type: 'triangle', gain: 0.14, attack: 0.004,
        filterType: 'bandpass', filterFreq: 260, filterQ: 3, bus: o.bus, pan: o.pan
      });
      noise(t, 0.09, { gain: 0.2, type: 'lowpass', freq: 560, sweepTo: 190, bus: o.bus, pan: o.pan });
    },

    crow(t, o) {
      for (let i = 0; i < 2; i++) {
        const s = t + i * 0.085;
        const carrier = ctx.createOscillator();
        carrier.type = 'sawtooth';
        carrier.frequency.setValueAtTime(vary(560, 0.04), s);
        carrier.frequency.exponentialRampToValueAtTime(320, s + 0.08);
        const mod = ctx.createOscillator();
        mod.type = 'sine';
        mod.frequency.value = vary(115, 0.05);
        const depth = ctx.createGain();
        depth.gain.setValueAtTime(260, s);
        depth.gain.linearRampToValueAtTime(90, s + 0.08);
        mod.connect(depth);
        depth.connect(carrier.frequency);

        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 1200;
        f.Q.value = 2.1;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, s);
        g.gain.linearRampToValueAtTime(0.22, s + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.09);
        carrier.connect(f);
        f.connect(g);
        outNode(g, o.pan, o.bus);
        carrier.start(s);
        carrier.stop(s + 0.13);
        mod.start(s);
        mod.stop(s + 0.13);

        noise(s, 0.07, { gain: 0.1, type: 'bandpass', freq: 1600, q: 1.4, bus: o.bus, pan: o.pan });
      }
    },

    guard_hit(t, o) {
      tone(t, 0.1, vary(130, 0.06), {
        type: 'triangle', gain: 0.34, attack: 0.002,
        slideTo: 78, slideTime: 0.09, bus: o.bus, pan: o.pan
      });
      noise(t, 0.07, { gain: 0.12, type: 'bandpass', freq: 1100, q: 0.8, bus: o.bus, pan: o.pan });
    },

    guard_down(t, o) {
      tone(t, 0.34, vary(200, 0.04), {
        type: 'triangle', gain: 0.3, attack: 0.004,
        slideTo: 70, slideTime: 0.3,
        filterType: 'lowpass', filterFreq: 700, bus: o.bus, pan: o.pan
      });
      noise(t, 0.2, { gain: 0.1, type: 'lowpass', freq: 500, sweepTo: 160, bus: o.bus, pan: o.pan });
    },

    hit(t, o) {
      tone(t, 0.035, vary(2200, 0.06), {
        type: 'sine', gain: 0.19, attack: 0.001,
        slideTo: 1300, slideTime: 0.03, bus: o.bus, pan: o.pan
      });
      noise(t, 0.012, { gain: 0.09, type: 'highpass', freq: 3400, attack: 0.001, bus: o.bus, pan: o.pan });
    },

    hit_armour(t, o) {
      tone(t, 0.14, vary(2350, 0.03), {
        type: 'square', gain: 0.07, attack: 0.001,
        filterType: 'bandpass', filterFreq: 2400, filterQ: 7, bus: o.bus, pan: o.pan
      });
      tone(t + 0.005, 0.2, vary(2900, 0.03), { type: 'sine', gain: 0.09, attack: 0.001, bus: o.bus, pan: o.pan });
      noise(t, 0.03, { gain: 0.07, type: 'highpass', freq: 4200, attack: 0.001, bus: o.bus, pan: o.pan });
    },

    pop(t, o) {
      const link = clamp(o.chain | 0, 0, CHAIN_SEMITONES.length - 1);
      const f = vary(392, 0.03) * Math.pow(2, CHAIN_SEMITONES[link] / 12);
      tone(t, 0.1, f * 0.72, {
        type: 'sine', gain: 0.32, attack: 0.002,
        slideTo: f * 2, slideTime: 0.07, bus: o.bus, pan: o.pan
      });
      noise(t, 0.05, {
        gain: 0.1, type: 'bandpass', freq: f * 2, q: 2, sweepTo: f * 3.4,
        bus: o.bus, pan: o.pan
      });
      tone(t + 0.012, 0.06, f * 3, { type: 'sine', gain: 0.05, attack: 0.002, bus: o.bus, pan: o.pan });
    },

    crack(t, o) {
      for (let i = 0; i < 3; i++) {
        noise(t + i * 0.017, 0.05 - i * 0.008, {
          gain: 0.17 - i * 0.03, type: 'bandpass', freq: 900 + i * 320, q: 1.1,
          bus: o.bus, pan: o.pan
        });
      }
      tone(t, 0.09, 190, {
        type: 'triangle', gain: 0.15, attack: 0.002,
        slideTo: 90, slideTime: 0.08, bus: o.bus, pan: o.pan
      });
    },

    surface(t, o) {
      noise(t, 0.32, {
        gain: 0.3, type: 'lowpass', freq: 430, sweepTo: 130, attack: 0.01,
        bus: o.bus, pan: o.pan
      });
      tone(t, 0.26, 115, {
        type: 'sine', gain: 0.22, attack: 0.008,
        slideTo: 58, slideTime: 0.24, bus: o.bus, pan: o.pan
      });
    },

    leak(t, o) {
      horn(t, 0.52, 57, 0.2, { bus: o.bus, pan: o.pan, attack: 0.04, cut: 650 });
      horn(t + 0.1, 0.42, 53, 0.12, { bus: o.bus, pan: o.pan, attack: 0.04, cut: 550 });
    },

    coin(t, o) {
      chime(t, 88, 0.24, 0.15, o);
      chime(t + 0.006, 95, 0.2, 0.06, o);
      noise(t, 0.015, { gain: 0.05, type: 'highpass', freq: 5200, attack: 0.001, bus: o.bus, pan: o.pan });
    },

    wave_horn(t, o) {
      horn(t, 0.7, 55, 0.15, { bus: o.bus, pan: o.pan, attack: 0.06, cut: 900 });
      horn(t + 0.16, 0.8, 60, 0.14, { bus: o.bus, pan: o.pan, attack: 0.06, cut: 1100 });
      horn(t + 0.16, 0.8, 67, 0.06, { bus: o.bus, pan: o.pan, attack: 0.08, cut: 1400 });
    },

    wave_clear(t, o) {
      const notes = [72, 76, 79, 84];
      for (let i = 0; i < notes.length; i++) {
        pluck(t + i * 0.1, notes[i], 0.32, 0.13, o);
        if (i === notes.length - 1) chime(t + i * 0.1 + 0.02, 96, 0.6, 0.05, o);
      }
    },

    cast_downpour(t, o) {
      noise(t, 1.1, {
        gain: 0.26, type: 'bandpass', freq: 1700, q: 0.6, sweepTo: 480,
        attack: 0.06, bus: o.bus, pan: o.pan
      });
      noise(t, 1.2, { gain: 0.1, type: 'highpass', freq: 3000, attack: 0.12, bus: o.bus, pan: o.pan });
      noise(t + 0.34, 1.25, {
        gain: 0.45, type: 'lowpass', freq: 230, sweepTo: 75,
        attack: 0.05, bus: o.bus, pan: o.pan
      });
      tone(t + 0.38, 1.1, 56, {
        type: 'sine', gain: 0.28, attack: 0.08,
        slideTo: 36, slideTime: 0.95, bus: o.bus, pan: o.pan
      });
    },

    cast_hands(t, o) {
      for (let i = 0; i < 4; i++) {
        noise(t + i * 0.05, 0.13, {
          gain: 0.09, type: 'highpass', freq: 2600, attack: 0.005, bus: o.bus, pan: o.pan
        });
      }
      pluck(t + 0.1, 72, 0.55, 0.14, o);
      pluck(t + 0.12, 76, 0.55, 0.11, o);
      pluck(t + 0.14, 79, 0.55, 0.1, o);
      chime(t + 0.2, 84, 0.8, 0.06, o);
    },

    intro(t, o) {
      noise(t, 0.22, {
        gain: 0.1, type: 'bandpass', freq: 900, q: 0.7, sweepTo: 2800,
        attack: 0.04, bus: o.bus, pan: o.pan
      });
      chime(t + 0.07, 84, 0.7, 0.12, o);
      chime(t + 0.11, 91, 0.6, 0.05, o);
    },

    boss(t, o) {
      tone(t, 1.35, 58, { type: 'sine', gain: 0.48, attack: 0.22, bus: o.bus, pan: o.pan });
      noise(t, 1.3, {
        gain: 0.28, type: 'lowpass', freq: 300, sweepTo: 85, attack: 0.3,
        bus: o.bus, pan: o.pan
      });
      tone(t + 0.18, 0.95, 92, {
        type: 'triangle', gain: 0.12, attack: 0.16,
        slideTo: 48, slideTime: 0.85, bus: o.bus, pan: o.pan
      });
    },

    star(t, o) {
      chime(t, 96, 0.5, 0.09, o);
      chime(t + 0.06, 100, 0.42, 0.06, o);
      chime(t + 0.12, 103, 0.36, 0.04, o);
      noise(t, 0.08, { gain: 0.04, type: 'highpass', freq: 6500, attack: 0.002, bus: o.bus, pan: o.pan });
    },

    victory(t, o) {
      const fanfare = [[0, 72], [0.18, 76], [0.36, 79], [0.54, 84]];
      for (const [dt, midi] of fanfare) {
        pluck(t + dt, midi, 0.5, 0.16, o);
        horn(t + dt, 0.42, midi, 0.07, { bus: o.bus, pan: o.pan, attack: 0.01, cut: 2200 });
      }
      for (const midi of [72, 76, 79, 84]) {
        horn(t + 0.8, 1.7, midi, 0.05, { bus: o.bus, pan: o.pan, attack: 0.12, cut: 2000 });
      }
      chime(t + 0.95, 100, 0.9, 0.04, o);
    },

    defeat(t, o) {
      const notes = [67, 64, 60];
      for (let i = 0; i < notes.length; i++) {
        pluck(t + i * 0.26, notes[i], 0.55, 0.15, o);
        horn(t + i * 0.26, 0.5, notes[i] - 12, 0.05, { bus: o.bus, pan: o.pan, attack: 0.03, cut: 900 });
      }
      tone(t + 0.55, 1.0, midiToFreq(48), {
        type: 'triangle', gain: 0.08, attack: 0.05,
        filterType: 'lowpass', filterFreq: 600, bus: o.bus, pan: o.pan
      });
    }
  };

  // ---------------------------------------------------------------- music scheduling

  function scheduleStep(bar, pos, t, level) {
    const chord = CHORDS[bar];
    if (pos === 0) bass(t, chord.root, 0.3);
    else if (pos === 8) bass(t, chord.root, 0.26);
    else if (pos === 6) bass(t, chord.root + 7, 0.13);
    else if (pos === 14) bass(t, chord.root + 12, 0.11);

    if (pos % 2 === 0) {
      const midi = MELODY[bar][pos / 2];
      if (midi) pluck(t, midi, 0.55, 0.16, { bus: musicBus, track: true });
    } else {
      shaker(t, pos === 3 || pos === 11);
    }

    if (level >= 2) {
      if (pos === 0 || pos === 8) kick(t);
      if (pos === 4 || pos === 12) snare(t);
      if (pos === 3 || pos === 7 || pos === 11 || pos === 15) {
        counter(t, chord.tones[(((pos - 3) >> 2) % 3)] - 12);
      }
    }

    if (level >= 3 && pos % 2 === 0) hat(t);
  }

  function scheduleAhead() {
    if (!musicActive || !ctx) return;
    const now = ctx.currentTime;
    if (musicNext < now - 0.05) musicNext = now + 0.02;
    let guard = 0;
    while (musicNext < now + LOOKAHEAD && guard++ < 32) {
      const step = musicStep;
      scheduleStep((step / 16) | 0, step % 16, musicNext, musicLevel);
      musicNext += STEP;
      musicStep = (musicStep + 1) % LOOP_STEPS;
    }
  }

  function scheduleOfflineMusic(level) {
    const total = ctx.length / ctx.sampleRate;
    const start = ctx.currentTime;
    const bars = Math.min(BARS * 2, Math.ceil(total / BAR) + 1);
    for (let b = 0; b < bars; b++) {
      const barStart = start + b * BAR;
      if (barStart >= total) break;
      const bar = b % BARS;
      for (let pos = 0; pos < 16; pos++) {
        const t = barStart + pos * STEP;
        if (t >= total) break;
        scheduleStep(bar, pos, t, level);
      }
    }
    if (level >= 3) startDrone(start + 0.05);
  }

  function startMusic() {
    if (!ctx || !graphReady || mutedFlag || paused || musicLevel <= 0 || musicActive) return;
    musicActive = true;
    const now = ctx.currentTime;
    const fade = musicFade.gain;
    fade.cancelScheduledValues(now);
    fade.setValueAtTime(0, now);
    fade.linearRampToValueAtTime(1, now + 0.15);
    if (isOffline()) {
      scheduleOfflineMusic(musicLevel);
      return;
    }
    musicStep = 0;
    musicNext = now + 0.08;
    scheduleAhead();
    musicTimer = setInterval(scheduleAhead, SCHED_MS);
    if (musicLevel === 3) startDrone(now + 0.12);
  }

  function stopMusic() {
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    musicActive = false;
    if (!ctx || !graphReady) {
      musicNodes.clear();
      droneChain = [];
      return;
    }
    const now = ctx.currentTime;
    const fade = musicFade.gain;
    fade.cancelScheduledValues(now);
    fade.setValueAtTime(clamp(fade.value, 0, 1), now);
    fade.linearRampToValueAtTime(0, now + 0.05);
    for (const node of musicNodes) {
      try { node.stop(now + 0.06); } catch (err) { /* already stopped */ }
      try { node.disconnect(); } catch (err) { /* already disconnected */ }
    }
    musicNodes.clear();
    for (const node of droneChain) {
      try { node.disconnect(); } catch (err) { /* already disconnected */ }
    }
    droneChain = [];
  }

  // ---------------------------------------------------------------- public

  function unlock() {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (err) { ctx = null; return null; }
    }
    unlocked = true;
    if (!ensureGraph()) return ctx;
    if (!isOffline() && typeof ctx.resume === 'function' && ctx.state !== 'running') {
      try {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (err) { /* autoplay policy */ }
    }
    if (pendingSamples.size) {
      const queued = Array.from(pendingSamples);
      pendingSamples.clear();
      for (const [name, url] of queued) loadSample(name, url);
    }
    if (!mutedFlag && !paused && musicLevel > 0) startMusic();
    return ctx;
  }

  function playSample(buffer, t, volume, pan) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    outNode(g, pan, sfxBus);
    src.start(t);
  }

  function play(name, opts = {}) {
    if (!ctx || !unlocked || mutedFlag) return false;
    if (!ensureGraph()) return false;
    if (ctx.state === 'closed') return false;
    const now = ctx.currentTime;
    const offlineCtx = isOffline();

    if (!offlineCtx) {
      const last = lastPlayed.get(name);
      if (last !== undefined && now - last < RATE_LIMIT) return false;
      lastPlayed.set(name, now);
      if (name === 'hit') {
        hitTimes = hitTimes.filter((when) => now - when < HIT_WINDOW);
        if (hitTimes.length >= HIT_CAP) return false;
        hitTimes.push(now);
      }
    }

    const volume = clamp(opts.volume ?? 1, 0, 2);
    const pan = clamp(opts.pan ?? 0, -1, 1);
    const t = now + 0.006;
    const sample = samples.get(name);
    if (sample) {
      playSample(sample, t, volume, pan);
      return true;
    }

    const synth = SYNTHS[name];
    if (!synth) return false;

    let bus = sfxBus;
    if (volume !== 1) {
      const vg = ctx.createGain();
      vg.gain.value = volume;
      vg.connect(sfxBus);
      bus = vg;
    }
    synth(t, { chain: opts.chain | 0, pan, bus });
    return true;
  }

  function setMuted(value) {
    const next = !!value;
    if (next === mutedFlag) return;
    mutedFlag = next;
    if (!ctx || !graphReady) return;
    const now = ctx.currentTime;
    const g = sfxBus.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(clamp(g.value, 0, 1), now);
    g.linearRampToValueAtTime(next ? 0 : SFX_GAIN, now + 0.03);
    if (next) stopMusic();
    else if (!paused && musicLevel > 0) startMusic();
  }

  function setMusic(level) {
    const next = clamp(Math.floor(Number(level) || 0), 0, 3);
    if (next === musicLevel && (next === 0 ? !musicActive : musicActive)) return;
    musicLevel = next;
    if (!ctx) return;
    if (!ensureGraph()) return;
    if (next === 0 || mutedFlag || paused) {
      stopMusic();
      return;
    }
    if (musicActive) stopMusic();
    startMusic();
  }

  function setPaused(value) {
    const next = !!value;
    if (next === paused) return;
    paused = next;
    if (next) stopMusic();
    else if (!mutedFlag && musicLevel > 0) startMusic();
  }

  function loadSample(name, url) {
    if (!ctx) {
      pendingSamples.set(name, url);
      return Promise.resolve(false);
    }
    if (!ensureGraph()) return Promise.resolve(false);
    return fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.arrayBuffer();
      })
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        samples.set(name, buffer);
        return true;
      })
      .catch(() => false);
  }

  return {
    unlock,
    play,
    setMuted,
    setMusic,
    setPaused,
    loadSample,
    get muted() { return mutedFlag; },
    set muted(value) { setMuted(value); },
    get context() { return ctx; }
  };
}
