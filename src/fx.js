// Marrow Road — FX layer.
// Pooled flat-shape particles for the Canvas 2D presentation layer.
// No DOM, no audio, no unseeded randomness. add() spawns, update(dt) advances
// by dt seconds, draw(g, layer) renders only 'ground' (under sprites) or 'top'.

const CAP = 400;
const TAU = Math.PI * 2;
const TOP = 'top';
const GROUND = 'ground';

const INK = '#2b1d14';
const PARCH = '#f6e7c1';
const GOLD = '#f2c230';
const GOLD_DARK = '#c99a1e';
const GREEN = '#6fbf3a';
const GREEN_LIGHT = '#a6d16b';
const GREEN_DARK = '#4f9a28';
const VIOLET = '#b98cff';
const VIOLET_LIGHT = '#e0d1ff';
const ORANGE = '#f08a24';
const DIRT = '#b8834a';
const DIRT_DARK = '#7a4f2c';
const DIRT_LIGHT = '#d9a866';
const TAN = '#e6cfa2';
const RED = '#d0453a';
const RAIN_LIGHT = '#a8d8f5';
const SCORCH = '#4a3423';

const HIT_GREENS = [GREEN, GREEN_LIGHT, GREEN_DARK, '#8fd45a'];
const SHELL_COLORS = ['#d9a866', '#c99556', '#e6cfa2', '#b8834a'];
const HUSK_COLORS = [TAN, '#d9b97e', '#c99556', '#b99a63'];
const DIRT_COLORS = [DIRT_DARK, DIRT, '#8a5a33', DIRT_LIGHT];
const SEED_COLORS = ['#c9a55a', '#a07a3e', GREEN];
const LEAF_COLORS = [GREEN, '#6fbf3a', GREEN_LIGHT, '#cfe6a0'];

// ---------- small math helpers ----------
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function easeOutCubic(t) { const u = 1 - t; return 1 - u * u * u; }
function easeOutBack(t) { const c = 1.70158; const u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; }
function tailFade(k, start) { return k < start ? 1 : 1 - (k - start) / (1 - start); }

// Small deterministic PRNG (mulberry32) so repeated previews look identical.
function makeRng(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- pooled slots ----------
function resetSlot(p) {
  p.alive = false;
  p.seq = 0;
  p.kind = '';
  p.layer = TOP;
  p.age = 0;
  p.life = 1;
  p.x = 0;
  p.y = 0;
  p.vx = 0;
  p.vy = 0;
  p.ax = 0;
  p.ay = 0;
  p.drag = 0;
  p.size = 0;
  p.rot = 0;
  p.vr = 0;
  p.phase = 0;
  p.color = '';
  p.alpha = 1;
  p.small = false;
  p.sx = 0;
  p.sy = 0;
  p.tx = 0;
  p.ty = 0;
  p.flight = 0.6;
  p.delay = 0;
  p.arc = 0;
  p.value = 0;
  p.onArrive = null;
  p.done = false;
  p.text = '';
  p.n = 0;
  p.r = 0;
  p.spawnAcc = 0;
}

function makeSlot() {
  const p = {};
  resetSlot(p);
  return p;
}

const instanceSeed = { n: 0 };

// Kinds that must not be dropped by the cap before their callback/readability
// is consumed: coins deliver value, labels are the whole point, rain is an emitter.
function isProtected(kind) {
  return kind === 'coin' || kind === 'chainlabel' || kind === 'floattext' || kind === 'rainemitter';
}

function starPath(g, s) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? s * 0.45 : s;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
}

export function createFx() {
  const seed = (0x5eed0000 ^ Math.imul(++instanceSeed.n, 0x9e3779b1)) >>> 0;
  const rng = makeRng(seed);
  const rand = (a, b) => a + (b - a) * rng();
  const pick = (arr) => arr[(rng() * arr.length) | 0];

  const pool = new Array(CAP);
  for (let i = 0; i < CAP; i++) pool[i] = makeSlot();
  let cursor = 0;
  let seqNo = 0;
  let coinCount = 0;

  // ---------- pool ----------
  function retire(p) {
    if (!p.alive) return;
    p.alive = false;
    if (p.kind === 'coin') {
      p.onArrive = null;
      coinCount = Math.max(0, coinCount - 1);
    }
  }

  function deliverCoin(p) {
    if (p.done) return;
    p.done = true;
    const cb = p.onArrive;
    const value = p.value;
    p.onArrive = null;
    if (typeof cb === 'function') cb(value);
  }

  function evictSlot() {
    let smallIdx = -1, otherIdx = -1, anyIdx = -1;
    let smallSeq = Infinity, otherSeq = Infinity, anySeq = Infinity;
    for (let i = 0; i < CAP; i++) {
      const p = pool[i];
      if (!p.alive) continue;
      if (p.seq < anySeq) { anySeq = p.seq; anyIdx = i; }
      if (p.small && p.seq < smallSeq) { smallSeq = p.seq; smallIdx = i; }
      if (!isProtected(p.kind) && p.seq < otherSeq) { otherSeq = p.seq; otherIdx = i; }
    }
    // Oldest small specks go first, then the oldest unprotected effect; only a
    // pool made entirely of protected effects drops one of those.
    const idx = smallIdx >= 0 ? smallIdx : (otherIdx >= 0 ? otherIdx : anyIdx);
    const p = pool[idx];
    if (p.kind === 'coin') deliverCoin(p);
    retire(p);
    return p;
  }

  function takeSlot() {
    for (let i = 0; i < CAP; i++) {
      const idx = (cursor + i) % CAP;
      if (!pool[idx].alive) {
        cursor = (idx + 1) % CAP;
        resetSlot(pool[idx]);
        return pool[idx];
      }
    }
    const p = evictSlot();
    resetSlot(p);
    return p;
  }

  function spawn(kind, layer, life, x, y) {
    const p = takeSlot();
    p.alive = true;
    p.seq = ++seqNo;
    p.kind = kind;
    p.layer = layer;
    p.life = life;
    p.x = x;
    p.y = y;
    return p;
  }

  // ---------- shared effect builders ----------
  function hitFlash(x, y, size, color) {
    const p = spawn('flash', TOP, 0.16, x, y);
    p.size = size;
    p.color = color;
  }

  function addPuff(x, y, size, color, life, layer, alpha) {
    const p = spawn('puff', layer, life, x, y);
    p.size = size;
    p.color = color;
    p.alpha = alpha == null ? 1 : alpha;
    p.vx = rand(-18, 18);
    p.vy = rand(-28, -8);
    p.drag = 2.4;
    p.small = size < 7;
    return p;
  }

  // ---------- per-kind adders ----------
  function addHit(x, y, dmgType) {
    if (dmgType === 'magic') {
      for (let i = 0; i < 7; i++) {
        const p = spawn('sparkle', TOP, rand(0.42, 0.66), x, y);
        const a = rng() * TAU;
        const sp = rand(40, 110);
        p.vx = Math.cos(a) * sp;
        p.vy = Math.sin(a) * sp - 14;
        p.drag = 2.2;
        p.size = rand(5, 8);
        p.color = i === 0 ? '#ffffff' : (i % 2 ? VIOLET : VIOLET_LIGHT);
        p.rot = rng() * TAU;
        p.vr = rand(-7, 7);
        p.small = true;
      }
      hitFlash(x, y, 11, VIOLET_LIGHT);
    } else if (dmgType === 'splash') {
      for (let i = 0; i < 7; i++) {
        const p = addPuff(x + rand(-10, 10), y + rand(-8, 6), rand(5, 9), i % 3 === 0 ? '#f6b45a' : (i % 2 ? ORANGE : DIRT_LIGHT), rand(0.4, 0.6), TOP, 0.95);
        p.vy = rand(-55, -18);
      }
      hitFlash(x, y, 9, ORANGE);
    } else {
      for (let i = 0; i < 6; i++) {
        const p = spawn('speck', TOP, rand(0.32, 0.52), x, y);
        const a = rng() * TAU;
        const sp = rand(70, 190);
        p.vx = Math.cos(a) * sp;
        p.vy = Math.sin(a) * sp - 20;
        p.drag = 2.4;
        p.size = rand(2.4, 4);
        p.color = pick(HIT_GREENS);
        p.small = true;
      }
      hitFlash(x, y, 8, PARCH);
    }
  }

  function addPop(x, y, sizeOpt, chainOpt) {
    const size = sizeOpt > 2 ? sizeOpt : 12;
    const chain = Math.max(0, Math.min(12, chainOpt | 0));
    const scale = 1 + chain * 0.06;

    const ring = spawn('popring', TOP, 0.38, x, y);
    ring.size = size * 1.9 * scale;
    ring.color = TAN;

    const shards = 7 + Math.min(6, chain) + (size > 15 ? 2 : 0);
    for (let i = 0; i < shards; i++) {
      const p = spawn('shard', TOP, rand(0.5, 0.78), x, y);
      const a = rng() * TAU;
      const sp = rand(60, 150) * Math.sqrt(scale);
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - 30;
      p.ay = 600;
      p.drag = 0.55;
      p.size = rand(3.2, 5.6) * Math.sqrt(scale);
      p.color = pick(SHELL_COLORS);
      p.rot = rng() * TAU;
      p.vr = rand(-11, 11);
    }
    addPuff(x, y, 5 * scale, TAN, 0.32, TOP, 0.9);
    hitFlash(x, y, 9 * scale, PARCH);
  }

  function addCrack(x, y, layerOpt) {
    const layer = Math.max(1, Math.min(3, layerOpt | 0 || 3));
    const shards = 8 + layer * 2;
    for (let i = 0; i < shards; i++) {
      const p = spawn('shard', TOP, rand(0.55, 0.9), x, y);
      const a = rng() * TAU;
      const sp = rand(50, 150) + layer * 8;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - 40;
      p.ay = 620;
      p.drag = 0.5;
      p.size = 3.2 + layer * 0.8 + rand(0, 2.6);
      p.color = pick(HUSK_COLORS);
      p.rot = rng() * TAU;
      p.vr = rand(-12, 12);
    }
    for (let i = 0; i < 3; i++) {
      addPuff(x + rand(-4, 4), y + rand(-4, 4), rand(3, 5.5), TAN, rand(0.3, 0.5), TOP, 0.9);
    }
    hitFlash(x, y, 9 + layer * 2, TAN);
  }

  function addBoom(x, y, rOpt) {
    const r = rOpt > 4 ? rOpt : 45;
    const sc = spawn('scorch', GROUND, 1.5, x, y);
    sc.size = r;
    const ring = spawn('boomring', TOP, 0.4, x, y);
    ring.size = r * 1.35;
    const flash = spawn('flash', TOP, 0.16, x, y);
    flash.size = r * 0.7;

    for (let i = 0; i < 9; i++) {
      const p = spawn('clod', TOP, rand(0.5, 0.85), x, y);
      const a = rng() * TAU;
      const sp = rand(50, 150);
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp * 0.5 - rand(70, 150);
      p.ay = 620;
      p.drag = 0.5;
      p.size = rand(3, 6);
      p.color = pick(DIRT_COLORS);
      p.rot = rng() * TAU;
      p.vr = rand(-9, 9);
    }
    for (let i = 0; i < 4; i++) {
      addPuff(x + rand(-r * 0.5, r * 0.5), y + rand(-r * 0.35, r * 0.35), rand(4, 8), DIRT_LIGHT, rand(0.4, 0.7), GROUND, 0.75);
    }
  }

  function addSeeds(x, y) {
    for (let i = 0; i < 8; i++) {
      const p = spawn('seed', TOP, rand(0.5, 0.8), x + rand(-4, 4), y + rand(-4, 4));
      const a = rng() * TAU;
      const sp = rand(40, 110);
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp * 0.5 - rand(60, 140);
      p.ay = 520;
      p.drag = 0.4;
      p.size = rand(2.8, 4.4);
      p.color = pick(SEED_COLORS);
      p.rot = rng() * TAU;
      p.vr = rand(-8, 8);
    }
  }

  function addCoin(x, y, opts) {
    const to = opts && opts.to && Number.isFinite(opts.to.x) && Number.isFinite(opts.to.y)
      ? opts.to
      : { x, y: y - 30 };
    const flight = rand(0.56, 0.64);
    const delay = Math.min(coinCount, 8) * 0.035; // slight stagger for coin showers
    const p = spawn('coin', TOP, delay + flight + 0.02, x, y);
    p.sx = x;
    p.sy = y;
    p.tx = to.x;
    p.ty = to.y;
    p.flight = flight;
    p.delay = delay;
    p.arc = 22 + Math.min(70, Math.hypot(to.x - x, to.y - y) * 0.18);
    p.value = opts ? opts.value : 0;
    p.onArrive = opts ? opts.onArrive : null;
    p.phase = rng() * TAU;
    coinCount++;
  }

  function addBuild(x, y) {
    const ring = spawn('ringdust', GROUND, 0.52, x, y);
    ring.size = 30;
    ring.color = TAN;
    for (let i = 0; i < 4; i++) {
      addPuff(x + rand(-9, 9), y + rand(-3, 7), rand(3, 6), DIRT_LIGHT, rand(0.4, 0.65), GROUND, 0.85);
    }
    for (let i = 0; i < 5; i++) {
      const p = spawn('leaf', TOP, rand(0.85, 1.2), x + rand(-10, 10), y + rand(-2, 8));
      const a = rand(-Math.PI * 0.9, -Math.PI * 0.1);
      const sp = rand(40, 95);
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - 20;
      p.ay = 55;
      p.drag = 1.4;
      p.size = rand(3.2, 5);
      p.color = pick(LEAF_COLORS);
      p.rot = rng() * TAU;
      p.vr = rand(-6, 6);
      p.phase = rng() * TAU;
    }
  }

  function addUpgrade(x, y) {
    const ring = spawn('ringdust', GROUND, 0.44, x, y);
    ring.size = 22;
    ring.color = PARCH;
    for (let i = 0; i < 7; i++) {
      const p = spawn('star', TOP, rand(0.9, 1.2), x + (i - 3) * 9 + rand(-5, 5), y + rand(-16, 8));
      p.vx = rand(-16, 16);
      p.vy = -rand(35, 95);
      p.drag = 1.1;
      p.size = rand(5, 8);
      p.color = GOLD;
      p.rot = rng() * TAU;
      p.vr = rand(-2, 2);
    }
  }

  function addSell(x, y) {
    for (let i = 0; i < 8; i++) {
      const p = spawn('coinbit', TOP, rand(0.45, 0.7), x + rand(-3, 3), y + rand(-3, 3));
      const a = rng() * TAU;
      const sp = rand(30, 110);
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - rand(40, 100);
      p.ay = 560;
      p.drag = 0.5;
      p.size = rand(3, 5.2);
      p.color = GOLD;
      p.rot = rng() * TAU;
      p.vr = rand(-10, 10);
    }
    for (let i = 0; i < 3; i++) {
      addPuff(x + rand(-8, 8), y + rand(-4, 6), rand(3.5, 6), DIRT_LIGHT, rand(0.45, 0.68), GROUND, 0.85);
    }
  }

  function addLeak(x, y) {
    for (let i = 0; i < 5; i++) {
      const p = addPuff(x + rand(-9, 9), y + rand(-9, 9), rand(7, 11), i === 0 ? '#b23a2f' : RED, rand(0.5, 0.8), TOP, 0.95);
      p.vy = rand(-45, -15);
    }
    const ring = spawn('ringdust', TOP, 0.55, x, y);
    ring.size = 26;
    ring.color = RED;
  }

  function addSurface(x, y) {
    for (let i = 0; i < 10; i++) {
      const p = spawn('clod', TOP, rand(0.45, 0.75), x, y);
      const a = rng() * TAU;
      const sp = rand(50, 160);
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp * 0.5 - rand(90, 190);
      p.ay = 640;
      p.drag = 0.45;
      p.size = rand(3, 5.6);
      p.color = pick(DIRT_COLORS);
      p.rot = rng() * TAU;
      p.vr = rand(-10, 10);
    }
    for (let i = 0; i < 4; i++) {
      addPuff(x + rand(-7, 7), y + rand(-4, 4), rand(3, 6), DIRT, rand(0.35, 0.6), GROUND, 0.8);
    }
  }

  function spawnDrip(em) {
    const a = rng() * TAU;
    const rad = Math.sqrt(rng()) * em.r;
    const p = spawn('drip', TOP, rand(0.16, 0.26), em.x + Math.cos(a) * rad, em.y + Math.sin(a) * rad - 14);
    p.vx = -26;
    p.vy = rand(380, 620);
    p.size = rand(8, 15);
    p.small = true;
  }

  function spawnSplash(em) {
    const a = rng() * TAU;
    const rad = Math.sqrt(rng()) * em.r;
    const p = spawn('splashring', GROUND, rand(0.24, 0.4), em.x + Math.cos(a) * rad, em.y + Math.sin(a) * rad);
    p.size = rand(5, 9);
    p.small = true;
  }

  function emitRain(p, dt) {
    if (p.age >= p.life) return;
    p.spawnAcc += dt;
    let guard = 0;
    while (p.spawnAcc >= 0.025 && guard < 14) {
      p.spawnAcc -= 0.025;
      spawnDrip(p);
      if (rng() < 0.6) spawnSplash(p);
      guard++;
    }
    if (guard >= 14) p.spawnAcc = 0;
  }

  function addRain(x, y, rOpt) {
    const r = rOpt > 4 ? rOpt : 75;
    // the logic's rain zone draws the cloud itself; this is the wet road it leaves behind, drying over 3.5 s
    const wet = spawn('wetpatch', GROUND, 5.5, x, y);
    wet.size = r;
    const em = spawn('rainemitter', TOP, 2.0, x, y);
    em.r = r;
    for (let i = 0; i < 22; i++) spawnDrip(em);
    for (let i = 0; i < 12; i++) spawnSplash(em);
  }

  function addHands(x, y) {
    const ring = spawn('ringdust', GROUND, 0.45, x, y);
    ring.size = 26;
    ring.color = GREEN;
    for (let i = 0; i < 9; i++) {
      const p = spawn('leaf', TOP, rand(0.7, 1.0), x + rand(-8, 8), y + rand(-4, 6));
      const a = rand(-Math.PI * 0.95, -Math.PI * 0.05);
      const sp = rand(70, 150);
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - 20;
      p.ay = 120;
      p.drag = 1.2;
      p.size = rand(3.2, 5.4);
      p.color = pick(LEAF_COLORS);
      p.rot = rng() * TAU;
      p.vr = rand(-9, 9);
      p.phase = rng() * TAU;
    }
    for (let i = 0; i < 4; i++) {
      const p = spawn('sparkle', TOP, rand(0.4, 0.65), x + rand(-10, 10), y + rand(-8, 4));
      p.vx = rand(-30, 30);
      p.vy = rand(-60, -20);
      p.drag = 1.5;
      p.size = rand(2.6, 4.2);
      p.color = i === 0 ? '#ffffff' : GREEN_LIGHT;
      p.small = true;
    }
  }

  function addDust(x, y) {
    for (let i = 0; i < 5; i++) {
      const p = addPuff(x + rand(-14, 14), y + rand(-2, 10), rand(4, 8), i % 3 === 0 ? '#e6cfa2' : (i % 2 ? '#d9a866' : '#f2e2c0'), rand(0.5, 0.75), GROUND, 0.95);
      p.vx = rand(-24, 24);
    }
  }

  function addText(x, y, text, color) {
    const p = spawn('floattext', TOP, 0.9, x, y);
    p.text = text == null ? '' : String(text);
    p.color = color || PARCH;
  }

  function addChain(x, y, nOpt) {
    const p = spawn('chainlabel', TOP, 1.1, x, y);
    p.n = Math.max(1, nOpt | 0 || 1);
  }

  // ---------- public add ----------
  function add(kind, x, y, opts = {}) {
    if (!opts) opts = {};
    const px = Number.isFinite(x) ? x : 0;
    const py = Number.isFinite(y) ? y : 0;
    switch (kind) {
      case 'hit': addHit(px, py, opts.dmgType); break;
      case 'pop': addPop(px, py, opts.size, opts.chain); break;
      case 'crack': addCrack(px, py, opts.layer); break;
      case 'boom': addBoom(px, py, opts.r); break;
      case 'seeds': addSeeds(px, py); break;
      case 'coin': addCoin(px, py, opts); break;
      case 'build': addBuild(px, py); break;
      case 'upgrade': addUpgrade(px, py); break;
      case 'sell': addSell(px, py); break;
      case 'leak': addLeak(px, py); break;
      case 'surface': addSurface(px, py); break;
      case 'rain': addRain(px, py, opts.r); break;
      case 'hands': addHands(px, py); break;
      case 'dust': addDust(px, py); break;
      case 'text': addText(px, py, opts.text, opts.color); break;
      case 'chain': addChain(px, py, opts.n); break;
      default: break;
    }
  }

  // ---------- update ----------
  function update(dt) {
    if (!(dt > 0)) return;
    for (let i = 0; i < CAP; i++) {
      const p = pool[i];
      if (!p.alive) continue;
      p.age += dt;

      if (p.kind === 'rainemitter') {
        emitRain(p, dt);
        if (p.age >= p.life) retire(p);
        continue;
      }
      if (p.kind === 'coin') {
        if (p.age >= p.delay + p.flight) {
          deliverCoin(p);
          retire(p);
        }
        continue;
      }
      if (p.kind === 'floattext' || p.kind === 'chainlabel') {
        if (p.age >= p.life) retire(p);
        continue;
      }

      if (p.drag) {
        const d = 1 - p.drag * dt;
        if (d > 0) { p.vx *= d; p.vy *= d; } else { p.vx = 0; p.vy = 0; }
      }
      p.vx += p.ax * dt;
      p.vy += p.ay * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt;

      if (p.age >= p.life) retire(p);
    }
  }

  // ---------- draw ----------
  function drawOne(g, p) {
    const k = p.life > 0 ? Math.min(1, p.age / p.life) : 1;

    switch (p.kind) {
      case 'speck': {
        const a = 1 - k;
        const sp = Math.hypot(p.vx, p.vy) || 1;
        const len = Math.min(7, p.size * 2.6);
        g.globalAlpha = a;
        g.strokeStyle = p.color;
        g.lineWidth = p.size;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - (p.vx / sp) * len, p.y - (p.vy / sp) * len);
        g.stroke();
        break;
      }
      case 'sparkle': {
        const a = 1 - k;
        const s = p.size * (1 - k * 0.35);
        g.globalAlpha = a;
        g.fillStyle = p.color;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.beginPath();
        g.moveTo(0, -s);
        g.quadraticCurveTo(0, 0, s, 0);
        g.quadraticCurveTo(0, 0, 0, s);
        g.quadraticCurveTo(0, 0, -s, 0);
        g.quadraticCurveTo(0, 0, 0, -s);
        g.fill();
        g.restore();
        break;
      }
      case 'puff': {
        const r = p.size * (0.6 + 0.9 * k);
        g.globalAlpha = (1 - k) * p.alpha;
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.fill();
        break;
      }
      case 'popring': {
        const r = p.size * (0.3 + 0.9 * easeOutCubic(k));
        g.globalAlpha = tailFade(k, 0.5);
        g.strokeStyle = INK;
        g.lineWidth = 4;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.stroke();
        g.strokeStyle = p.color || TAN;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(p.x, p.y, r * 0.82, 0, TAU);
        g.stroke();
        break;
      }
      case 'shard': {
        const s = p.size;
        g.globalAlpha = tailFade(k, 0.45);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.beginPath();
        g.moveTo(0, -s);
        g.lineTo(s * 0.85, s * 0.2);
        g.lineTo(s * 0.3, s * 0.95);
        g.lineTo(-s * 0.75, s * 0.4);
        g.closePath();
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 1.6;
        g.lineJoin = 'round';
        g.stroke();
        g.restore();
        break;
      }
      case 'clod': {
        const s = p.size;
        g.globalAlpha = tailFade(k, 0.5);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.beginPath();
        g.moveTo(-s, -s * 0.4);
        g.lineTo(s * 0.85, -s * 0.25);
        g.lineTo(s * 0.6, s * 0.9);
        g.lineTo(-s * 0.8, s * 0.5);
        g.closePath();
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 1.6;
        g.lineJoin = 'round';
        g.stroke();
        g.restore();
        break;
      }
      case 'seed': {
        const s = p.size;
        g.globalAlpha = tailFade(k, 0.4);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.beginPath();
        g.ellipse(0, 0, s, s * 0.62, 0, 0, TAU);
        g.fill();
        if (s > 3) {
          g.strokeStyle = INK;
          g.lineWidth = 1.4;
          g.stroke();
        }
        g.restore();
        break;
      }
      case 'scorch': {
        const a = (1 - k) * 0.5;
        g.globalAlpha = a;
        g.fillStyle = SCORCH;
        g.beginPath();
        g.ellipse(p.x, p.y, p.size, p.size * 0.74, 0, 0, TAU);
        g.fill();
        g.globalAlpha = a * 0.9;
        g.fillStyle = INK;
        g.beginPath();
        g.ellipse(p.x, p.y - p.size * 0.05, p.size * 0.55, p.size * 0.4, 0, 0, TAU);
        g.fill();
        break;
      }
      case 'boomring': {
        const r = p.size * (0.25 + 0.95 * easeOutCubic(k));
        g.globalAlpha = 1 - k;
        g.strokeStyle = INK;
        g.lineWidth = 7;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.stroke();
        g.strokeStyle = ORANGE;
        g.lineWidth = 3.5;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.stroke();
        break;
      }
      case 'flash': {
        g.globalAlpha = (1 - k) * 0.85;
        g.fillStyle = p.color || ORANGE;
        g.beginPath();
        g.arc(p.x, p.y, p.size * (0.35 + 0.7 * k), 0, TAU);
        g.fill();
        break;
      }
      case 'coin': {
        if (p.age < p.delay) return;
        const t = clamp01((p.age - p.delay) / p.flight);
        const e = t * t * (3 - 2 * t);
        const cx = p.sx + (p.tx - p.sx) * e;
        const cy = p.sy + (p.ty - p.sy) * e - Math.sin(Math.PI * t) * p.arc;
        const flip = Math.cos((p.age - p.delay) * 16 + p.phase);
        const sx = 0.72 + 0.28 * Math.abs(flip);
        g.save();
        g.translate(cx, cy);
        g.scale(sx, 1);
        g.fillStyle = flip < 0 ? GOLD_DARK : GOLD;
        g.beginPath();
        g.arc(0, 0, 8, 0, TAU);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 2;
        g.stroke();
        g.strokeStyle = flip < 0 ? '#8a5a33' : PARCH;
        g.lineWidth = 1.4;
        g.beginPath();
        g.arc(0, 0, 5, 0, TAU);
        g.stroke();
        g.restore();
        break;
      }
      case 'coinbit': {
        const s = p.size;
        const flip = Math.cos(p.rot * 3);
        const sc = Math.max(0.15, Math.abs(flip));
        g.globalAlpha = tailFade(k, 0.35);
        g.save();
        g.translate(p.x, p.y);
        g.scale(sc, 1);
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(0, 0, s, 0, TAU);
        g.fill();
        if (s > 2.5) {
          g.strokeStyle = INK;
          g.lineWidth = 1.6;
          g.stroke();
        }
        g.restore();
        break;
      }
      case 'ringdust': {
        const r = p.size * (0.3 + 0.95 * easeOutCubic(k));
        g.globalAlpha = (1 - k) * 0.9;
        g.strokeStyle = p.color || DIRT_LIGHT;
        g.lineWidth = 5;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.stroke();
        g.globalAlpha = (1 - k) * 0.35;
        g.strokeStyle = INK;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.stroke();
        break;
      }
      case 'leaf': {
        const s = p.size;
        const sway = Math.sin(p.age * 7 + p.phase) * 3;
        g.globalAlpha = tailFade(k, 0.35);
        g.save();
        g.translate(p.x + sway, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.beginPath();
        g.ellipse(0, 0, s, s * 0.55, 0, 0, TAU);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 1.4;
        g.stroke();
        g.strokeStyle = 'rgba(43,29,20,0.35)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(-s * 0.7, 0);
        g.lineTo(s * 0.7, 0);
        g.stroke();
        g.restore();
        break;
      }
      case 'star': {
        const s = p.size;
        g.globalAlpha = tailFade(k, 0.4);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        starPath(g, s);
        g.fillStyle = p.color;
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 1.7;
        g.lineJoin = 'round';
        g.stroke();
        g.restore();
        break;
      }
      case 'wetpatch': {
        const age = p.age, w = age < 1.6 ? 0 : age < 2.0 ? (age - 1.6) / 0.4 : Math.max(0, 1 - (age - 2.0) / 3.5);
        if (w <= 0) break;
        const r = p.size;
        g.globalAlpha = 0.13 * w; g.fillStyle = INK;
        g.beginPath(); g.ellipse(p.x, p.y, r * 0.92, r * 0.66, 0, 0, TAU); g.fill();
        g.globalAlpha = 0.32 * w; g.fillStyle = RAIN_LIGHT;
        g.beginPath(); g.ellipse(p.x - r * 0.3, p.y - r * 0.3, r * 0.36, r * 0.06, -0.2, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(p.x + r * 0.22, p.y + r * 0.12, r * 0.24, r * 0.045, -0.2, 0, TAU); g.fill();
        break;
      }
      case 'drip': {
        const sp = Math.hypot(p.vx, p.vy) || 1;
        g.globalAlpha = (1 - k) * 0.85;
        g.strokeStyle = RAIN_LIGHT;
        g.lineWidth = 3;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - (p.vx / sp) * p.size, p.y - (p.vy / sp) * p.size);
        g.stroke();
        break;
      }
      case 'splashring': {
        const r = p.size * (0.2 + 0.9 * easeOutCubic(k));
        g.globalAlpha = (1 - k) * 0.8;
        g.strokeStyle = RAIN_LIGHT;
        g.lineWidth = 1.8;
        g.beginPath();
        g.ellipse(p.x, p.y, r, r * 0.55, 0, 0, TAU);
        g.stroke();
        break;
      }
      case 'floattext': {
        if (!p.text) return;
        const rise = 26 * easeOutCubic(Math.min(1, k * 1.15));
        const popIn = p.age < 0.12 ? 0.75 + 0.25 * easeOutBack(p.age / 0.12) : 1;
        const a = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
        g.globalAlpha = a;
        g.save();
        g.translate(p.x, p.y - rise);
        g.scale(popIn, popIn);
        g.font = '800 15px system-ui, "Segoe UI", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 4.5;
        g.strokeStyle = INK;
        g.strokeText(p.text, 0, 0);
        g.fillStyle = p.color || PARCH;
        g.fillText(p.text, 0, 0);
        g.restore();
        break;
      }
      case 'chainlabel': {
        let sc;
        let a = 1;
        if (p.age < 0.13) {
          sc = 0.7 + 0.42 * easeOutBack(p.age / 0.13);
        } else if (p.age < 0.7) {
          sc = 1.12 - 0.12 * ((p.age - 0.13) / 0.57);
        } else {
          const u = Math.min(1, (p.age - 0.7) / 0.4);
          sc = 1 - 0.1 * u;
          a = 1 - u;
        }
        const base = 1 + Math.min(12, p.n) * 0.012;
        g.globalAlpha = a;
        g.save();
        g.translate(p.x, p.y);
        g.scale(sc * base, sc * base);
        g.font = '800 26px system-ui, "Segoe UI", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        const label = 'CHAIN x' + p.n;
        g.lineWidth = 7;
        g.strokeStyle = INK;
        g.strokeText(label, 0, 0);
        g.fillStyle = GOLD;
        g.fillText(label, 0, 0);
        g.restore();
        break;
      }
      default:
        break;
    }
  }

  function draw(g, layer) {
    if (layer !== GROUND && layer !== TOP) return;
    g.save();
    for (let i = 0; i < CAP; i++) {
      const p = pool[i];
      if (!p.alive || p.layer !== layer) continue;
      g.globalAlpha = 1;
      drawOne(g, p);
    }
    g.restore();
  }

  function clear() {
    for (let i = 0; i < CAP; i++) {
      const p = pool[i];
      if (!p.alive) continue;
      // A hard reset drops pending coin callbacks: the world is being reset.
      if (p.kind === 'coin') {
        p.done = true;
        p.onArrive = null;
      }
      p.alive = false;
    }
    coinCount = 0;
    cursor = 0;
  }

  return { add, update, draw, clear };
}
