// Marrow Road — deterministic tower-defense rules.

export const meta = { minPlayers: 1, maxPlayers: 1, tickRate: 10, serverTick: true };

// ---------- geometry (frozen contract, verbatim) ----------
const ROAD = [
  [-30, 110], [200, 110], [260, 170], [260, 300], [320, 380], [470, 390],
  [540, 330], [540, 200], [600, 140], [740, 140], [800, 200], [800, 330],
  [860, 400], [990, 400],
];
const PLOTS = [
  [110, 175], [330, 110], [190, 230], [340, 280], [400, 460], [440, 300],
  [610, 260], [470, 170], [670, 72], [690, 230], [880, 260], [230, 400],
];
const ROAD_HALF_WIDTH = 22;
const LANE_LIMIT = ROAD_HALF_WIDTH - 4;
const PLOT_RADIUS = 26;
const RALLY_RANGE = 110;
const ENTRY = { x: 14, y: 110 };
const FAIR = { x: 920, y: 420 };

const SEGMENTS = [];
const CUM = [0];
for (let i = 1; i < ROAD.length; i++) {
  const [x1, y1] = ROAD[i - 1], [x2, y2] = ROAD[i];
  const len = Math.hypot(x2 - x1, y2 - y1);
  SEGMENTS.push({ x1, y1, x2, y2, ux: (x2 - x1) / len, uy: (y2 - y1) / len, nx: -(y2 - y1) / len, ny: (x2 - x1) / len, len });
  CUM.push(CUM[i - 1] + len);
}
const ROAD_LENGTH = CUM[CUM.length - 1];

function roadAt(d) {
  if (d <= 0) { const s = SEGMENTS[0]; return { x: s.x1, y: s.y1, ux: s.ux, uy: s.uy, nx: s.nx, ny: s.ny }; }
  if (d >= ROAD_LENGTH) { const s = SEGMENTS[SEGMENTS.length - 1]; return { x: s.x2, y: s.y2, ux: s.ux, uy: s.uy, nx: s.nx, ny: s.ny }; }
  let i = 0;
  while (i < SEGMENTS.length - 1 && d > CUM[i + 1]) i++;
  const s = SEGMENTS[i], t = d - CUM[i];
  return { x: s.x1 + s.ux * t, y: s.y1 + s.uy * t, ux: s.ux, uy: s.uy, nx: s.nx, ny: s.ny };
}

function nearestRoad(x, y) {
  let best = { x: ROAD[0][0], y: ROAD[0][1], d: 0, dist: Infinity };
  for (let i = 0; i < SEGMENTS.length; i++) {
    const s = SEGMENTS[i];
    const t = Math.max(0, Math.min(s.len, (x - s.x1) * s.ux + (y - s.y1) * s.uy));
    const px = s.x1 + s.ux * t, py = s.y1 + s.uy * t;
    const dist = Math.hypot(x - px, y - py);
    if (dist < best.dist) best = { x: px, y: py, d: CUM[i] + t, dist };
  }
  return best;
}

function distToRoad(x, y) { return nearestRoad(x, y).dist; }

// ---------- data tables ----------
const TOWER_DATA = {
  scarecrow: {
    name: 'Scarecrow Post', dmgType: 'physical', targetsAir: false, targetsGround: true,
    levels: [
      { cost: 70, range: 0, damage: 0, cooldownTicks: 10, guards: 3, guardHp: 60, guardDamage: 4 },
      { cost: 110, range: 0, damage: 0, cooldownTicks: 10, guards: 3, guardHp: 90, guardDamage: 6 },
      { cost: 160, range: 0, damage: 0, cooldownTicks: 10, guards: 3, guardHp: 130, guardDamage: 9 },
    ],
    specs: {
      veterans: { name: 'Hay Veterans', cost: 230, range: 0, damage: 0, cooldownTicks: 10, blurb: 'Sturdier guards with hay-bale padding and a faster return.', guards: 3, guardHp: 220, guardDamage: 14, guardRespawnTicks: 60 },
      crowkeeper: { name: 'Crow Keeper', cost: 230, range: 130, damage: 12, cooldownTicks: 8, blurb: 'A trained crow pecks both ground pests and flyers.', targetsAir: true, guards: 3, guardHp: 130, guardDamage: 9, crow: true },
    },
  },
  pea: {
    name: 'Pea Slingers', dmgType: 'physical', targetsAir: true, targetsGround: true,
    levels: [
      { cost: 80, range: 140, damage: 7, cooldownTicks: 6 },
      { cost: 120, range: 150, damage: 11, cooldownTicks: 6 },
      { cost: 170, range: 160, damage: 16, cooldownTicks: 5 },
    ],
    specs: {
      volley: { name: 'Rapid Volley', cost: 250, range: 160, damage: 14, cooldownTicks: 2, blurb: 'Three slings keep a steady stream of peas in the air.' },
      sniper: { name: 'Long Shot', cost: 250, range: 260, damage: 70, cooldownTicks: 14, blurb: 'One huge pea, aimed at the toughest pest in reach.', sniper: true },
    },
  },
  lantern: {
    name: 'Moth Lantern', dmgType: 'magic', targetsAir: true, targetsGround: true,
    levels: [
      { cost: 100, range: 120, damage: 20, cooldownTicks: 16 },
      { cost: 150, range: 125, damage: 34, cooldownTicks: 15 },
      { cost: 210, range: 130, damage: 50, cooldownTicks: 14 },
    ],
    specs: {
      chain: { name: 'Arc Lantern', cost: 280, range: 130, damage: 55, cooldownTicks: 14, blurb: 'A violet arc leaps between three more nearby pests.', jumps: 3, jumpRange: 70, jumpMul: 0.8 },
      glow: { name: 'Dim Glow', cost: 280, range: 130, damage: 45, cooldownTicks: 14, blurb: 'The lantern dims; everything near it wades through honeyed light.', slowAura: 0.4 },
    },
  },
  mortar: {
    name: 'Pumpkin Mortar', dmgType: 'splash', targetsAir: false, targetsGround: true,
    levels: [
      { cost: 120, range: 150, damage: 24, cooldownTicks: 30, splash: 45 },
      { cost: 170, range: 150, damage: 38, cooldownTicks: 28, splash: 50 },
      { cost: 240, range: 160, damage: 55, cooldownTicks: 26, splash: 55 },
    ],
    specs: {
      cluster: { name: 'Seed Cluster', cost: 300, range: 160, damage: 55, cooldownTicks: 26, splash: 55, blurb: 'The shell bursts into four more seeds around the impact.', seeds: 4, seedDamage: 20, seedRadius: 30 },
      sticky: { name: 'Syrup Patch', cost: 300, range: 160, damage: 55, cooldownTicks: 26, splash: 55, blurb: 'Leaves a sticky patch that slows and stings everything in it.', syrup: { r: 50, durationTicks: 40, slow: 0.5, dps: 8 } },
    },
  },
};

const ENEMY_DATA = {
  beetle: { name: 'Beetle', hp: 40, speed: 50, bounty: 5, leak: 1, flying: false, armour: 0, blockDamage: 4 },
  aphid: { name: 'Aphid Swarm', hp: 12, speed: 70, bounty: 1, leak: 1, flying: false, armour: 0, blockDamage: 2 },
  snail: { name: 'Armoured Snail', hp: 120, speed: 32, bounty: 12, leak: 2, flying: false, armour: 0.6, blockDamage: 8 },
  gnat: { name: 'Gnat', hp: 30, speed: 75, bounty: 4, leak: 1, flying: true, armour: 0, blockDamage: 0 },
  mole: { name: 'Mole', hp: 90, speed: 45, bounty: 10, leak: 1, flying: false, armour: 0, burrowed: true, blockDamage: 6 },
  husk: {
    name: 'Husk Beetle', hp: 110, speed: 40, bounty: 3, leak: 3, flying: false, armour: 0.3, blockDamage: 6,
    layers: {
      3: { hp: 110, speed: 40, armour: 0.3, bounty: 3, leak: 3 },
      2: { hp: 70, speed: 50, armour: 0.15, bounty: 3, leak: 2 },
      1: { hp: 35, speed: 62, armour: 0, bounty: 3, leak: 1 },
    },
  },
  caterpillar: { name: 'Great Caterpillar', hp: 2800, speed: 22, bounty: 150, leak: 20, flying: false, armour: 0.3, blockDamage: 30 },
};

const ABILITY_DATA = {
  downpour: { name: 'Downpour', radius: 75, cooldownTicks: 300, damage: 15, pulses: 4, pulseEvery: 5, slow: 0.5, slowTicks: 40, durationTicks: 20 },
  hands: { name: 'Helping Hands', cooldownTicks: 250, guards: 2, guardHp: 120, guardDamage: 8, lifeTicks: 150 },
};

const WAVE_TABLE = [
  [{ kind: 'beetle', count: 8, spacing: 10 }],
  [{ kind: 'beetle', count: 8, spacing: 10 }, { kind: 'aphid', count: 2, spacing: 20 }],
  [{ kind: 'beetle', count: 8, spacing: 10 }, { kind: 'snail', count: 3, spacing: 12 }],
  [{ kind: 'beetle', count: 10, spacing: 9 }, { kind: 'aphid', count: 3, spacing: 18 }, { kind: 'snail', count: 3, spacing: 12 }],
  [{ kind: 'beetle', count: 6, spacing: 10 }, { kind: 'gnat', count: 8, spacing: 8 }, { kind: 'snail', count: 2, spacing: 14 }],
  [{ kind: 'beetle', count: 10, spacing: 9 }, { kind: 'gnat', count: 10, spacing: 8 }, { kind: 'snail', count: 4, spacing: 12 }, { kind: 'aphid', count: 2, spacing: 18 }],
  [{ kind: 'beetle', count: 8, spacing: 10 }, { kind: 'mole', count: 6, spacing: 14 }, { kind: 'gnat', count: 6, spacing: 8 }],
  [{ kind: 'beetle', count: 10, spacing: 9 }, { kind: 'mole', count: 8, spacing: 12 }, { kind: 'snail', count: 4, spacing: 12 }, { kind: 'gnat', count: 8, spacing: 8 }],
  [{ kind: 'beetle', count: 12, spacing: 8 }, { kind: 'mole', count: 8, spacing: 12 }, { kind: 'snail', count: 6, spacing: 11 }, { kind: 'gnat', count: 10, spacing: 7 }, { kind: 'aphid', count: 3, spacing: 18 }],
  [{ kind: 'husk', count: 8, spacing: 9 }, { kind: 'beetle', count: 8, spacing: 9 }, { kind: 'gnat', count: 6, spacing: 8 }],
  [{ kind: 'husk', count: 12, spacing: 8 }, { kind: 'snail', count: 6, spacing: 11 }, { kind: 'mole', count: 6, spacing: 12 }, { kind: 'gnat', count: 8, spacing: 8 }],
  [{ kind: 'husk', count: 16, spacing: 7 }, { kind: 'mole', count: 8, spacing: 11 }, { kind: 'gnat', count: 10, spacing: 7 }, { kind: 'aphid', count: 4, spacing: 16 }],
  [{ kind: 'husk', count: 20, spacing: 6 }, { kind: 'snail', count: 8, spacing: 10 }, { kind: 'gnat', count: 10, spacing: 7 }, { kind: 'mole', count: 6, spacing: 12 }],
  [{ kind: 'husk', count: 26, spacing: 6 }, { kind: 'gnat', count: 10, spacing: 7 }, { kind: 'mole', count: 8, spacing: 10 }, { kind: 'aphid', count: 4, spacing: 16 }],
  [{ kind: 'caterpillar', count: 1, spacing: 1 }, { kind: 'husk', count: 12, spacing: 7 }, { kind: 'gnat', count: 10, spacing: 7 }],
];

export const config = {
  enemyHealthScale: 1,
  coinIncomeScale: 1,
  towerCostScale: 1,
  waveCount: 15,
  guardRespawnSec: 10,
  huskFirstWave: 10,
  startCoins: 340,
  lives: 20,
  firstCountdown: 200,
  betweenCountdown: 150,
  waveGraceTicks: 200,
  waveClearBonus: 88,
  waveClearBonusPerWave: 16,
  caps: [20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 30, 36, 42, 50, 56, 60],
  towers: TOWER_DATA,
  enemies: ENEMY_DATA,
  abilities: ABILITY_DATA,
  waves: WAVE_TABLE,
};

// ---------- static view data ----------
function scaleCost(c) { return Math.round(c * config.towerCostScale); }

const STATIC = {
  stage: { w: 960, h: 540 },
  road: ROAD,
  roadHalfWidth: ROAD_HALF_WIDTH,
  roadLength: Math.round(ROAD_LENGTH * 10) / 10,
  plots: PLOTS.map(([x, y]) => ({ x, y })),
  plotRadius: PLOT_RADIUS,
  entry: { ...ENTRY },
  fair: { ...FAIR },
  rallyRange: RALLY_RANGE,
  towers: {},
  enemies: {},
  abilities: {},
};

for (const kind of Object.keys(TOWER_DATA)) {
  const d = TOWER_DATA[kind];
  const levels = d.levels.map((l) => ({ ...l, cost: scaleCost(l.cost) }));
  const specs = {};
  for (const sk of Object.keys(d.specs)) specs[sk] = { ...d.specs[sk], cost: scaleCost(d.specs[sk].cost) };
  STATIC.towers[kind] = { name: d.name, dmgType: d.dmgType, targetsAir: d.targetsAir, targetsGround: d.targetsGround, levels, specs };
}
for (const kind of Object.keys(ENEMY_DATA)) {
  const d = ENEMY_DATA[kind];
  const out = { name: d.name, flying: !!d.flying, armour: d.armour || 0, burrowed: !!d.burrowed, leak: d.leak, bounty: d.bounty };
  if (d.layers) out.layers = d.layers;
  STATIC.enemies[kind] = out;
}
STATIC.abilities.downpour = { name: ABILITY_DATA.downpour.name, radius: ABILITY_DATA.downpour.radius, cooldownTicks: ABILITY_DATA.downpour.cooldownTicks, damage: ABILITY_DATA.downpour.damage, slow: ABILITY_DATA.downpour.slow, slowTicks: ABILITY_DATA.downpour.slowTicks };
STATIC.abilities.hands = { name: ABILITY_DATA.hands.name, cooldownTicks: ABILITY_DATA.hands.cooldownTicks, guards: ABILITY_DATA.hands.guards, guardHp: ABILITY_DATA.hands.guardHp, lifeTicks: ABILITY_DATA.hands.lifeTicks };

// ---------- small helpers ----------
function r01(ctx, state) {
  if (ctx && typeof ctx.random === 'function') {
    const v = ctx.random();
    if (Number.isFinite(v)) return Math.min(0.999999, Math.max(0, v));
  }
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return state.seed / 4294967296;
}

function event(state, kind, x, y, extra) {
  const e = { id: ++state.serial, kind, tick: state.tick, x: x || 0, y: y || 0 };
  if (extra) Object.assign(e, extra);
  state.events.push(e);
  return e;
}

function capFor(wave) {
  const w = Math.max(1, Math.min(config.caps.length - 1, wave || 1));
  return config.caps[w];
}

function positionEnemy(e) {
  if (e.lane > LANE_LIMIT) e.lane = LANE_LIMIT;
  if (e.lane < -LANE_LIMIT) e.lane = -LANE_LIMIT;
  const p = roadAt(e.d);
  e.x = p.x + p.nx * e.lane;
  e.y = p.y + p.ny * e.lane;
  e.angle = Math.atan2(p.uy, p.ux);
}

function positionGuard(g) {
  const p = roadAt(g.d);
  g.x = p.x;
  g.y = p.y;
}

function makeEnemy(state, kind, layer, wave, d, lane) {
  const base = ENEMY_DATA[kind];
  const def = kind === 'husk' ? base.layers[layer] : base;
  const hp = Math.max(1, Math.round(def.hp * config.enemyHealthScale));
  const e = {
    id: ++state.serial,
    kind,
    layer: kind === 'husk' ? layer : 0,
    hp,
    maxHp: hp,
    d,
    lane,
    x: 0,
    y: 0,
    angle: 0,
    speed: def.speed / 10,
    flying: !!base.flying,
    burrowed: kind === 'mole',
    armour: def.armour !== undefined ? def.armour : (base.armour || 0),
    slowUntil: 0,
    blockedBy: null,
    segments: kind === 'caterpillar' ? 10 : 0,
    wave,
    baseSpeed: def.speed / 10,
    slowMul: 1,
    bounty: def.bounty !== undefined ? def.bounty : base.bounty,
    leak: def.leak !== undefined ? def.leak : base.leak,
    blockDamage: base.blockDamage || 0,
    nextBlockHit: 0,
    spawnTick: -1,
  };
  positionEnemy(e);
  return e;
}

function spawnAt(state, kind, layer, wave, d, lane, opts) {
  const e = makeEnemy(state, kind, layer, wave, d, lane);
  e.spawnTick = state.tick;
  state.enemies.push(e);
  if (!opts || opts.spawnEvent !== false) event(state, 'spawn', e.x, e.y, { enemyId: e.id, enemy: kind, layer: e.layer });
  if ((!opts || opts.intro !== false) && !state.seen[kind]) {
    state.seen[kind] = true;
    event(state, 'intro', e.x, e.y, { enemy: kind });
  }
  if (kind === 'caterpillar') event(state, 'bossArrive', e.x, e.y, { enemyId: e.id });
  return e;
}

function findEnemy(state, id) { return state.enemies.find((e) => e.id === id) || null; }
function findGuard(state, id) { return state.guards.find((g) => g.id === id) || null; }
function findTower(state, plot) { return state.towers[plot] || null; }

function releaseGuard(state, guardId) {
  for (const g of state.guards) if (g.engaged === guardId) g.engaged = null;
  for (const e of state.enemies) if (e.blockedBy === guardId) e.blockedBy = null;
}

function releaseEnemy(state, enemyId) {
  for (const g of state.guards) if (g.engaged === enemyId) g.engaged = null;
  for (const e of state.enemies) if (e.blockedBy && e.id === enemyId) e.blockedBy = null;
}

function slowEnemy(e, until, mul, n) {
  if (e.slowUntil <= n) { e.slowUntil = until; e.slowMul = mul; }
  else { e.slowUntil = Math.max(e.slowUntil, until); e.slowMul = Math.min(e.slowMul, mul); }
}

function towerStats(tower) {
  const d = TOWER_DATA[tower.kind];
  const lv = d.levels[Math.min(3, tower.level) - 1];
  const out = { range: lv.range, damage: lv.damage, cooldownTicks: lv.cooldownTicks, splash: lv.splash || 0, dmgType: d.dmgType, targetsAir: d.targetsAir, targetsGround: d.targetsGround, guards: lv.guards, guardHp: lv.guardHp, guardDamage: lv.guardDamage };
  if (tower.level === 4 && tower.spec) {
    const sp = d.specs[tower.spec];
    if (sp.range !== undefined) out.range = sp.range;
    if (sp.damage !== undefined) out.damage = sp.damage;
    if (sp.cooldownTicks !== undefined) out.cooldownTicks = sp.cooldownTicks;
    if (sp.splash !== undefined) out.splash = sp.splash;
    if (sp.targetsAir !== undefined) out.targetsAir = sp.targetsAir;
    out.specData = sp;
  }
  return out;
}

function guardStats(tower) {
  const lv = TOWER_DATA.scarecrow.levels[Math.min(3, tower.level) - 1];
  const out = { hp: lv.guardHp, damage: lv.guardDamage, respawnTicks: config.guardRespawnSec * 10, guards: 3 };
  if (tower.level === 4 && tower.spec === 'veterans') {
    const sp = TOWER_DATA.scarecrow.specs.veterans;
    out.hp = sp.guardHp; out.damage = sp.guardDamage; out.respawnTicks = sp.guardRespawnTicks;
  }
  return out;
}

function guardSlotOffset(slot) { return (slot - 1) * 14; }

function addGuardsForTower(state, tower) {
  const st = guardStats(tower);
  const rally = tower.rally || nearestRoad(PLOTS[tower.plot][0], PLOTS[tower.plot][1]);
  tower.rally = { x: rally.x, y: rally.y };
  tower.rallyD = rally.d;
  for (let slot = 0; slot < 3; slot++) {
    const d = Math.max(0, Math.min(ROAD_LENGTH, tower.rallyD + guardSlotOffset(slot)));
    const g = {
      id: ++state.serial, plot: tower.plot, slot, x: 0, y: 0, hp: st.hp, maxHp: st.hp,
      alive: true, respawnTick: 0, engaged: null, expiresTick: null,
      d, targetD: d, damage: st.damage, respawnTicks: st.respawnTicks, nextHit: 0,
    };
    positionGuard(g);
    state.guards.push(g);
  }
}

function refreshTowerGuards(state, tower) {
  const st = guardStats(tower);
  for (const g of state.guards) {
    if (g.plot !== tower.plot) continue;
    g.maxHp = st.hp;
    if (g.alive) g.hp = st.hp;
    g.damage = st.damage;
    g.respawnTicks = st.respawnTicks;
  }
}

function downGuard(state, g, n) {
  if (!g.alive) return;
  g.alive = false;
  g.hp = 0;
  g.engaged = null;
  g.respawnTick = g.expiresTick !== null ? Infinity : n + g.respawnTicks;
  event(state, 'guardDown', g.x, g.y, { guardId: g.id, plot: g.plot });
  for (const e of state.enemies) if (e.blockedBy === g.id) e.blockedBy = null;
}

function killEnemy(state, e, n, ctx) {
  const idx = state.enemies.indexOf(e);
  if (idx < 0) return;
  state.enemies.splice(idx, 1);
  const bounty = Math.max(0, Math.round((e.bounty || 0) * config.coinIncomeScale));
  state.coins += bounty;
  state.stats.coinsEarned += bounty;
  state.stats.kills += 1;
  state.score += bounty * 10;
  if (n - state.lastKillTick <= 4) state.chain += 1; else state.chain = 1;
  state.lastKillTick = n;
  if (state.chain > state.stats.chainBest) state.stats.chainBest = state.chain;
  event(state, 'kill', e.x, e.y, { enemyId: e.id, enemy: e.kind, layer: e.layer, bounty, wave: e.wave });
  releaseEnemy(state, e.id);
  if (e.kind === 'husk' && e.layer > 1) {
    const child = spawnAt(state, 'husk', e.layer - 1, e.wave, e.d, e.lane, { spawnEvent: false, intro: false });
    event(state, 'crack', e.x, e.y, { enemyId: e.id, childId: child.id, layer: child.layer });
  }
}

function damageEnemy(state, e, amount, type, n, opts) {
  if (!e || e.hp <= 0) return 0;
  if (e.spawnTick === state.tick && e.spawnTick >= 0 && n === state.tick) return 0;
  if (e.burrowed) {
    if (type !== 'splash') return 0;
    e.burrowed = false;
    event(state, 'surface', e.x, e.y, { enemyId: e.id });
  }
  let dmg = amount;
  if (type === 'physical') dmg *= (1 - (e.armour || 0));
  dmg = Math.max(0, Math.round(dmg * 10) / 10);
  if (dmg <= 0) return 0;
  e.hp -= dmg;
  event(state, 'hit', e.x, e.y, { enemyId: e.id, dmgType: type, amount: dmg });
  if (e.kind === 'caterpillar') {
    while (e.segments > 0 && e.hp <= e.maxHp * (e.segments - 1) / 10) {
      e.segments -= 1;
      const child = spawnAt(state, 'husk', 3, e.wave, Math.max(0, e.d - 20), e.lane, { spawnEvent: false, intro: false });
      event(state, 'segment', e.x, e.y, { childId: child.id });
    }
  }
  if (e.hp <= 0) killEnemy(state, e, n, null);
  return dmg;
}

function splashDamage(state, x, y, radius, dmg, n, hitAir, dmgType) {
  const list = state.enemies.slice();
  for (const e of list) {
    if (e.hp <= 0) continue;
    if (e.flying && !hitAir) continue;
    if (Math.hypot(e.x - x, e.y - y) > radius) continue;
    damageEnemy(state, e, dmg, dmgType || 'splash', n, null);
  }
}

// ---------- setup ----------
export function setup(ctx, players) {
  const id = (Array.isArray(players) && players[0]) || (typeof players === 'string' ? players : 'player-1');
  const tick = ctx && Number.isFinite(ctx.tick) ? ctx.tick : 0;
  return {
    selfId: id,
    players: { [id]: { id, connected: true, x: 480, z: 270 } },
    phase: 'playing',
    result: null,
    tick,
    serial: 0,
    lives: config.lives,
    coins: config.startCoins,
    score: 0,
    stars: 0,
    wave: 0,
    waveCount: config.waveCount,
    nextWaveTick: tick + config.firstCountdown,
    countdownStartTick: tick,
    pending: [],
    towers: new Array(12).fill(null),
    enemies: [],
    guards: [],
    projectiles: [],
    zones: [],
    abilities: { downpour: { readyTick: tick }, hands: { readyTick: tick } },
    seen: {},
    events: [],
    stats: { kills: 0, leaks: 0, coinsEarned: 0, coinsSpent: 0, maxAlive: 0, maxAliveByWave: {}, chainBest: 0 },
    seed: 987654321,
    waveSpawnDoneTick: null,
    lastClearWave: 0,
    chain: 0,
    lastKillTick: -99,
  };
}

// ---------- validation ----------
export function validateAction(state, playerId, action, ctx) {
  try {
    if (!state || !state.players || typeof state.players !== 'object' || !Object.hasOwn(state.players, playerId)) return false;
    if (!action || typeof action !== 'object' || Array.isArray(action)) return false;
    const n = ctx && Number.isFinite(ctx.tick) ? ctx.tick : state.tick;
    if (action.type === 'restart') return !!state.result;
    if (action.type === 'tick') return false;
    if (state.result || state.phase !== 'playing') return false;
    const isPlot = (p) => Number.isInteger(p) && p >= 0 && p < 12;
    switch (action.type) {
      case 'build': {
        const plot = action.plot;
        if (!isPlot(plot) || state.towers[plot]) return false;
        if (!Object.hasOwn(TOWER_DATA, action.tower)) return false;
        const cost = STATIC.towers[action.tower].levels[0].cost;
        return state.coins >= cost;
      }
      case 'upgrade': {
        if (!isPlot(action.plot)) return false;
        const t = findTower(state, action.plot);
        if (!t || (action.level !== 2 && action.level !== 3)) return false;
        if (t.level !== action.level - 1) return false;
        return state.coins >= STATIC.towers[t.kind].levels[action.level - 1].cost;
      }
      case 'specialize': {
        if (!isPlot(action.plot)) return false;
        const t = findTower(state, action.plot);
        if (!t || t.level !== 3) return false;
        const data = TOWER_DATA[t.kind];
        if (!Object.hasOwn(data.specs, action.spec)) return false;
        return state.coins >= STATIC.towers[t.kind].specs[action.spec].cost;
      }
      case 'sell': {
        if (!isPlot(action.plot)) return false;
        return !!findTower(state, action.plot);
      }
      case 'rally': {
        if (!isPlot(action.plot)) return false;
        const t = findTower(state, action.plot);
        if (!t || t.kind !== 'scarecrow') return false;
        if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return false;
        const [px, py] = PLOTS[action.plot];
        if (Math.hypot(action.x - px, action.y - py) > RALLY_RANGE) return false;
        return distToRoad(action.x, action.y) <= ROAD_HALF_WIDTH + 6;
      }
      case 'cast': {
        if (action.ability !== 'downpour' && action.ability !== 'hands') return false;
        if (n < state.abilities[action.ability].readyTick) return false;
        if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return false;
        return distToRoad(action.x, action.y) <= ROAD_HALF_WIDTH + 6;
      }
      case 'nextWave': {
        return state.nextWaveTick !== null && state.wave < config.waveCount;
      }
      default:
        return false;
    }
  } catch {
    return false;
  }
}

// ---------- player actions ----------
export function applyAction(state, playerId, action, ctx) {
  if (!state || !action) return state;
  if (action.type === 'tick') {
    if (state.result) return state;
    if (playerId !== null && playerId !== undefined) return state;
    tick(state, ctx && Number.isFinite(ctx.tick) ? ctx.tick : state.tick + 1, ctx);
    return state;
  }
  if (!validateAction(state, playerId, action, ctx)) return state;
  const n = ctx && Number.isFinite(ctx.tick) ? ctx.tick : state.tick;
  switch (action.type) {
    case 'restart':
      return setup(ctx, [playerId]);
    case 'build': {
      const plot = action.plot;
      const cost = STATIC.towers[action.tower].levels[0].cost;
      state.coins -= cost;
      state.stats.coinsSpent += cost;
      const tower = {
        plot, kind: action.tower, level: 1, spec: null, spent: cost, rally: null,
        nextFireTick: n, lastFireTick: -999, aim: 0, builtTick: n,
      };
      if (tower.kind === 'scarecrow') addGuardsForTower(state, tower);
      state.towers[plot] = tower;
      const [x, y] = PLOTS[plot];
      event(state, 'build', x, y, { plot, tower: tower.kind, level: 1, spec: null });
      return state;
    }
    case 'upgrade': {
      const t = findTower(state, action.plot);
      const cost = STATIC.towers[t.kind].levels[action.level - 1].cost;
      state.coins -= cost;
      state.stats.coinsSpent += cost;
      t.level = action.level;
      t.spent += cost;
      if (t.kind === 'scarecrow') refreshTowerGuards(state, t);
      const [x, y] = PLOTS[action.plot];
      event(state, 'upgrade', x, y, { plot: action.plot, tower: t.kind, level: t.level, spec: t.spec });
      return state;
    }
    case 'specialize': {
      const t = findTower(state, action.plot);
      const cost = STATIC.towers[t.kind].specs[action.spec].cost;
      state.coins -= cost;
      state.stats.coinsSpent += cost;
      t.level = 4;
      t.spec = action.spec;
      t.spent += cost;
      if (t.kind === 'scarecrow') refreshTowerGuards(state, t);
      const [x, y] = PLOTS[action.plot];
      event(state, 'specialize', x, y, { plot: action.plot, tower: t.kind, level: 4, spec: t.spec });
      return state;
    }
    case 'sell': {
      const t = findTower(state, action.plot);
      const refund = Math.floor(0.6 * t.spent);
      state.coins += refund;
      state.stats.coinsEarned += refund;
      state.towers[action.plot] = null;
      if (t.kind === 'scarecrow') {
        for (const g of state.guards) if (g.plot === action.plot) { g.alive = false; g.expiresTick = n; }
        state.guards = state.guards.filter((g) => g.plot !== action.plot);
        releaseGuard(state, -1);
      }
      const [x, y] = PLOTS[action.plot];
      event(state, 'sell', x, y, { plot: action.plot, tower: t.kind, level: t.level, spec: t.spec, refund });
      return state;
    }
    case 'rally': {
      const t = findTower(state, action.plot);
      const nr = nearestRoad(action.x, action.y);
      t.rally = { x: nr.x, y: nr.y };
      t.rallyD = nr.d;
      for (const g of state.guards) {
        if (g.plot !== action.plot) continue;
        g.targetD = Math.max(0, Math.min(ROAD_LENGTH, nr.d + guardSlotOffset(g.slot)));
        g.engaged = null;
      }
      for (const e of state.enemies) if (e.blockedBy !== null) {
        const g = findGuard(state, e.blockedBy);
        if (g && g.plot === action.plot) e.blockedBy = null;
      }
      event(state, 'rally', nr.x, nr.y, { plot: action.plot });
      return state;
    }
    case 'cast': {
      if (action.ability === 'downpour') {
        const a = ABILITY_DATA.downpour;
        state.abilities.downpour.readyTick = n + a.cooldownTicks;
        state.zones.push({ id: ++state.serial, kind: 'rain', x: action.x, y: action.y, r: a.radius, untilTick: n + a.durationTicks, nextPulseTick: n, pulsesLeft: a.pulses });
        event(state, 'cast', action.x, action.y, { ability: 'downpour', r: a.radius });
      } else {
        const a = ABILITY_DATA.hands;
        state.abilities.hands.readyTick = n + a.cooldownTicks;
        const nr = nearestRoad(action.x, action.y);
        for (let slot = 0; slot < a.guards; slot++) {
          const d = Math.max(0, Math.min(ROAD_LENGTH, nr.d + (slot - 0.5) * 14));
          const g = {
            id: ++state.serial, plot: -1, slot, x: 0, y: 0, hp: a.guardHp, maxHp: a.guardHp,
            alive: true, respawnTick: 0, engaged: null, expiresTick: n + a.lifeTicks,
            d, targetD: d, damage: a.guardDamage, respawnTicks: 100, nextHit: 0,
          };
          positionGuard(g);
          state.guards.push(g);
        }
        event(state, 'cast', action.x, action.y, { ability: 'hands', r: 20 });
      }
      return state;
    }
    case 'nextWave': {
      const remaining = Math.max(0, state.nextWaveTick - n);
      const bonus = Math.max(0, Math.round(Math.ceil(remaining / 10) * config.coinIncomeScale));
      state.coins += bonus;
      state.stats.coinsEarned += bonus;
      state.nextWaveTick = null;
      state.countdownStartTick = null;
      launchWave(state, n, true, bonus);
      return state;
    }
    default:
      return state;
  }
}

// ---------- waves ----------
function waveGroupsFor(wave) {
  if (wave >= config.waveCount) return WAVE_TABLE[WAVE_TABLE.length - 1].map((g) => ({ ...g }));
  const base = WAVE_TABLE[Math.max(0, wave - 1)];
  if (!base) return [];
  const out = [];
  for (const g of base) {
    if (g.kind === 'husk' && wave < config.huskFirstWave) out.push({ ...g, kind: 'beetle' });
    else out.push({ ...g });
  }
  return out;
}

function previewGroupsFor(wave) {
  const mix = config.huskFirstWave < 10 && wave >= config.huskFirstWave && wave <= 9;
  const out = [];
  for (const g of waveGroupsFor(wave)) {
    if (mix && g.kind === 'beetle') {
      const husks = Math.floor(g.count / 3);
      if (g.count - husks > 0) out.push({ ...g, count: g.count - husks });
      if (husks > 0) out.push({ kind: 'husk', count: husks, spacing: g.spacing });
    } else {
      out.push(g);
    }
  }
  return out;
}

function scheduleWave(state, wave) {
  let t = state.tick + 15;
  const groups = waveGroupsFor(wave);
  const huskMix = config.huskFirstWave < 10 && wave >= config.huskFirstWave && wave <= 9;
  for (const g of groups) {
    let last = t;
    if (g.kind === 'aphid') {
      for (let s = 0; s < g.count; s++) {
        for (let k = 0; k < 5; k++) {
          const at = t + s * g.spacing + k * 3;
          state.pending.push({ kind: 'aphid', layer: 0, atTick: at, wave });
          last = Math.max(last, at);
        }
      }
      t = last + 20;
      continue;
    }
    for (let i = 0; i < g.count; i++) {
      let kind = g.kind;
      if (kind === 'beetle' && huskMix && i % 3 === 2) kind = 'husk';
      const at = t + i * g.spacing;
      state.pending.push({ kind, layer: kind === 'husk' ? 3 : 0, atTick: at, wave });
      last = Math.max(last, at);
    }
    t = last + 20;
  }
  state.pending.sort((a, b) => a.atTick - b.atTick || a.wave - b.wave);
}

function launchWave(state, n, early, bonus) {
  state.wave += 1;
  state.waveSpawnDoneTick = null;
  scheduleWave(state, state.wave);
  event(state, 'waveStart', ENTRY.x, ENTRY.y, { wave: state.wave, early: !!early, bonus: bonus || 0 });
}

function bossSegments(state) {
  let left = 0;
  for (const e of state.enemies) if (e.kind === 'caterpillar') left += e.segments;
  return left;
}

function spawnStep(state, n, ctx) {
  const cap = capFor(state.wave);
  while (state.pending.length) {
    const p = state.pending[0];
    if (p.atTick > n) break;
    const reserve = p.kind === 'caterpillar' ? 11 : 1;
    if (state.enemies.length + bossSegments(state) + reserve > cap) break;
    state.pending.shift();
    const lane = (r01(ctx, state) * 2 - 1) * 12;
    const e = spawnAt(state, p.kind, p.layer || 0, p.wave, 0, lane);
    if (p.kind === 'husk') e.layer = p.layer;
  }
  if (!state.pending.length && state.wave > 0 && state.waveSpawnDoneTick === null) state.waveSpawnDoneTick = n;
}

function flowStep(state, n, ctx) {
  if (state.result) return;
  if (state.wave > 0 && !state.pending.length && !state.enemies.length && state.lastClearWave < state.wave) {
    const bonus = Math.max(0, Math.round((config.waveClearBonus + config.waveClearBonusPerWave * state.wave) * config.coinIncomeScale));
    state.coins += bonus;
    state.stats.coinsEarned += bonus;
    state.lastClearWave = state.wave;
    event(state, 'waveClear', FAIR.x, FAIR.y, { wave: state.wave, bonus });
  }
  if (state.nextWaveTick !== null) {
    if (n >= state.nextWaveTick) {
      state.nextWaveTick = null;
      state.countdownStartTick = null;
      launchWave(state, n, false, 0);
    }
    return;
  }
  if (state.result || state.wave <= 0 || state.wave >= config.waveCount) return;
  if (state.pending.length) { state.waveSpawnDoneTick = null; return; }
  if (state.waveSpawnDoneTick === null) state.waveSpawnDoneTick = n;
  const since = n - state.waveSpawnDoneTick;
  if (!state.enemies.length || since >= config.waveGraceTicks) {
    state.countdownStartTick = n;
    state.nextWaveTick = n + config.betweenCountdown;
  }
}

// ---------- tick phases ----------
function zonesStep(state, n) {
  const keep = [];
  for (const z of state.zones) {
    if (n >= z.untilTick) continue;
    if (z.kind === 'rain') {
      if (z.pulsesLeft > 0 && n >= z.nextPulseTick) {
        const a = ABILITY_DATA.downpour;
        const list = state.enemies.slice();
        for (const e of list) {
          if (e.hp <= 0) continue;
          if (Math.hypot(e.x - z.x, e.y - z.y) > z.r) continue;
          damageEnemy(state, e, a.damage, 'splash', n, null);
          if (e.hp > 0) slowEnemy(e, n + a.slowTicks, 1 - a.slow, n);
        }
        z.pulsesLeft -= 1;
        z.nextPulseTick = n + a.pulseEvery;
      }
      keep.push(z);
    } else if (z.kind === 'syrup') {
      if (n >= z.nextPulseTick) {
        const list = state.enemies.slice();
        for (const e of list) {
          if (e.hp <= 0 || e.flying) continue;
          if (Math.hypot(e.x - z.x, e.y - z.y) > z.r) continue;
          damageEnemy(state, e, 4, 'splash', n, null);
          if (e.hp > 0) slowEnemy(e, n + 5, 0.5, n);
        }
        z.nextPulseTick = n + 5;
      }
      keep.push(z);
    } else {
      keep.push(z);
    }
  }
  state.zones = keep;
}

function auraStep(state, n) {
  for (const t of state.towers) {
    if (!t || t.kind !== 'lantern' || t.spec !== 'glow') continue;
    const s = towerStats(t);
    const [x, y] = PLOTS[t.plot];
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      if (Math.hypot(e.x - x, e.y - y) > s.range) continue;
      slowEnemy(e, n + 2, 1 - TOWER_DATA.lantern.specs.glow.slowAura, n);
    }
  }
}

function guardsStep(state, n) {
  for (const g of state.guards) {
    if (g.expiresTick !== null && n >= g.expiresTick) {
      if (g.alive) {
        g.alive = false;
        g.engaged = null;
        event(state, 'guardDown', g.x, g.y, { guardId: g.id, plot: g.plot });
        for (const e of state.enemies) if (e.blockedBy === g.id) e.blockedBy = null;
      }
      continue;
    }
    if (!g.alive) {
      if (g.respawnTick !== Infinity && n >= g.respawnTick) {
        g.alive = true;
        g.hp = g.maxHp;
        g.d = g.targetD;
        g.engaged = null;
        g.nextHit = n;
        positionGuard(g);
        event(state, 'guardUp', g.x, g.y, { guardId: g.id, plot: g.plot });
      }
      continue;
    }
    if (g.engaged === null) {
      const diff = g.targetD - g.d;
      if (Math.abs(diff) > 0.5) {
        const step = Math.min(Math.abs(diff), 6);
        g.d += Math.sign(diff) * step;
        positionGuard(g);
      }
    }
    if (g.engaged !== null) {
      const e = findEnemy(state, g.engaged);
      if (!e || e.hp <= 0) g.engaged = null;
    }
  }
  state.guards = state.guards.filter((g) => g.alive || (g.expiresTick === null && g.respawnTick !== Infinity) || (g.expiresTick !== null && n < g.expiresTick));
}

function enemiesStep(state, n) {
  const list = state.enemies.slice();
  for (const e of list) {
    if (e.hp <= 0 || state.enemies.indexOf(e) < 0) continue;
    if (e.blockedBy !== null) {
      const g = findGuard(state, e.blockedBy);
      if (!g || !g.alive) e.blockedBy = null;
    }
    if (e.blockedBy === null && !e.flying && !e.burrowed) {
      let best = null, bestDist = 11;
      for (const g of state.guards) {
        if (!g.alive || g.engaged !== null) continue;
        const diff = Math.abs(g.d - e.d);
        if (diff < bestDist) { best = g; bestDist = diff; }
      }
      if (best) {
        e.blockedBy = best.id;
        best.engaged = e.id;
        e.nextBlockHit = n + 10;
        best.nextHit = n + 10;
        event(state, 'block', e.x, e.y, { guardId: best.id, enemyId: e.id });
      }
    }
    if (e.blockedBy !== null) {
      e.speed = 0;
      const g = findGuard(state, e.blockedBy);
      if (g && g.alive) {
        if (e.nextBlockHit <= n) {
          e.nextBlockHit = n + 10;
          g.hp -= e.blockDamage;
          if (g.hp <= 0) {
            downGuard(state, g, n);
          }
        }
        if (g.alive && g.nextHit <= n) {
          g.nextHit = n + 10;
          damageEnemy(state, e, g.damage, 'physical', n, null);
        }
      }
      if (e.hp <= 0) continue;
    } else if (e.spawnTick === n) {
      e.speed = 0;
    } else {
      const mul = e.slowUntil > n ? e.slowMul : 1;
      e.speed = Math.round(e.baseSpeed * mul * 1000) / 1000;
      e.d += e.speed;
      positionEnemy(e);
      if (e.d >= ROAD_LENGTH) {
        state.lives = Math.max(0, state.lives - e.leak);
        state.stats.leaks += 1;
        const idx = state.enemies.indexOf(e);
        if (idx >= 0) state.enemies.splice(idx, 1);
        releaseEnemy(state, e.id);
        event(state, 'leak', FAIR.x, FAIR.y, { enemyId: e.id, enemy: e.kind, lives: e.leak });
      }
    }
  }
}

function pickTarget(state, tower, s) {
  const [tx, ty] = PLOTS[tower.plot];
  let best = null, bestScore = -Infinity;
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    if (e.flying && !s.targetsAir) continue;
    if (e.burrowed && !s.splash) continue;
    if (Math.hypot(e.x - tx, e.y - ty) > s.range) continue;
    const score = s.specData && s.specData.sniper ? e.hp * 10000 + e.d : e.d;
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}

function projectileKind(tower) {
  if (tower.kind === 'pea') return tower.spec === 'sniper' ? 'snipe' : 'pea';
  if (tower.kind === 'lantern') return tower.spec === 'chain' ? 'chain' : 'bolt';
  if (tower.kind === 'mortar') return 'shell';
  return 'crow';
}

function flightTicks(kind) {
  if (kind === 'pea' || kind === 'crow') return 2;
  if (kind === 'snipe' || kind === 'bolt' || kind === 'chain') return 3;
  return 6;
}

function towersStep(state, n) {
  for (const tower of state.towers) {
    if (!tower) continue;
    const s = towerStats(tower);
    if (!s.damage || s.range <= 0) continue;
    if (n < tower.nextFireTick) continue;
    const target = pickTarget(state, tower, s);
    if (!target) continue;
    const [tx, ty] = PLOTS[tower.plot];
    let toX = target.x, toY = target.y, targetId = target.id;
    if (tower.kind === 'mortar') {
      const leadD = target.d + target.speed * 6;
      const p = roadAt(leadD);
      toX = p.x + p.nx * target.lane;
      toY = p.y + p.ny * target.lane;
      targetId = null;
    }
    const kind = projectileKind(tower);
    const id = ++state.serial;
    state.projectiles.push({
      id, kind, plot: tower.plot, fromX: tx, fromY: ty, toX, toY, targetId,
      fireTick: n, hitTick: n + flightTicks(kind), dmgType: s.dmgType,
      damage: s.damage, splash: s.splash || 0, spec: tower.spec, level: tower.level,
    });
    if (kind === 'shell' && tower.spec === 'cluster') {
      const sp = TOWER_DATA.mortar.specs.cluster;
      const offs = [[14, 0], [-14, 0], [0, 14], [0, -14]];
      for (const [ox, oy] of offs) {
        state.projectiles.push({
          id: ++state.serial, kind: 'seed', plot: tower.plot, fromX: tx, fromY: ty,
          toX: toX + ox, toY: toY + oy, targetId: null, fireTick: n, hitTick: n + flightTicks('seed'),
          dmgType: 'splash', damage: sp.seedDamage, splash: 18, spec: 'cluster', level: tower.level,
        });
      }
    }
    tower.nextFireTick = n + s.cooldownTicks;
    tower.lastFireTick = n;
    tower.aim = Math.atan2(toY - ty, toX - tx);
    event(state, 'fire', tx, ty, { plot: tower.plot, tower: tower.kind, spec: tower.spec, projectileId: id });
  }
}

function resolveProjectiles(state, n) {
  const keep = [];
  for (const p of state.projectiles) {
    if (p.targetId !== null) {
      const t = findEnemy(state, p.targetId);
      if (t && t.hp > 0) { p.toX = t.x; p.toY = t.y; }
    }
    if (n < p.hitTick) { keep.push(p); continue; }
    if (p.kind === 'seed') {
      splashDamage(state, p.toX, p.toY, p.splash || 18, p.damage, n, false, 'splash');
      continue;
    }
    if (p.kind === 'shell') {
      const splash = p.splash || 45;
      splashDamage(state, p.toX, p.toY, splash, p.damage, n, false, 'splash');
      const sp = p.spec === 'sticky' ? TOWER_DATA.mortar.specs.sticky : null;
      if (sp && sp.syrup) {
        state.zones.push({ id: ++state.serial, kind: 'syrup', x: p.toX, y: p.toY, r: sp.syrup.r, untilTick: n + sp.syrup.durationTicks, nextPulseTick: n });
      }
      continue;
    }
    let target = p.targetId !== null ? findEnemy(state, p.targetId) : null;
    if (!target || target.hp <= 0) continue;
    const amount = p.damage;
    damageEnemy(state, target, amount, p.dmgType, n, null);
    if (p.spec === 'chain') {
      const sp = TOWER_DATA.lantern.specs.chain;
      const list = state.enemies.slice();
      let jumps = 0;
      for (const e of list) {
        if (jumps >= sp.jumps) break;
        if (e.hp <= 0 || e.id === target.id) continue;
        if (Math.hypot(e.x - target.x, e.y - target.y) > sp.jumpRange) continue;
        damageEnemy(state, e, amount * sp.jumpMul, 'magic', n, null);
        jumps += 1;
      }
    }
  }
  state.projectiles = keep;
}

function endGame(state, res) {
  state.result = res;
  state.phase = res;
  if (res === 'win') {
    state.stars = state.lives >= 18 ? 3 : (state.lives >= 10 ? 2 : 1);
    state.score += state.lives * 100 + state.stars * 200;
    event(state, 'win', FAIR.x, FAIR.y, { stars: state.stars, score: state.score });
  } else {
    state.stars = 0;
    event(state, 'loss', FAIR.x, FAIR.y, { stars: 0, score: state.score });
  }
}

function tick(state, n, ctx) {
  state.events = [];
  state.tick = n;
  zonesStep(state, n);
  if (state.result) return;
  auraStep(state, n);
  guardsStep(state, n);
  enemiesStep(state, n);
  towersStep(state, n);
  resolveProjectiles(state, n);
  spawnStep(state, n, ctx);
  flowStep(state, n, ctx);
  const alive = state.enemies.length;
  if (alive > state.stats.maxAlive) state.stats.maxAlive = alive;
  const mw = state.stats.maxAliveByWave;
  if (!mw[state.wave] || alive > mw[state.wave]) mw[state.wave] = alive;
  if (!state.result) {
    if (state.lives <= 0) endGame(state, 'loss');
    else if (state.wave >= state.waveCount && !state.pending.length && !state.enemies.length) endGame(state, 'win');
  }
}

// ---------- views ----------
export function isGameOver(state, ctx) {
  return { over: !!state.result, winners: state.result === 'win' ? [state.selfId] : [] };
}

function previewFor(state) {
  const next = state.wave + 1;
  if (state.result || next > state.waveCount) return null;
  const counts = new Map();
  for (const g of previewGroupsFor(next)) counts.set(g.kind, (counts.get(g.kind) || 0) + g.count);
  return { wave: next, groups: Array.from(counts, ([kind, count]) => ({ kind, count })) };
}

export function viewFor(state, playerId, ctx) {
  return {
    ...state,
    static: STATIC,
    preview: previewFor(state),
    cap: capFor(Math.max(1, state.wave)),
    countdown: state.nextWaveTick === null ? null : Math.max(0, state.nextWaveTick - state.tick),
    tickRate: meta.tickRate,
  };
}

export function summarize(state) {
  return {
    phase: state.result || state.phase,
    wave: state.wave,
    lives: state.lives,
    coins: state.coins,
    alive: state.enemies.length,
    towers: state.towers.filter(Boolean).length,
    tick: state.tick,
    kills: state.stats.kills,
    leaks: state.stats.leaks,
    maxAlive: state.stats.maxAlive,
  };
}

// ---------- static routes ----------
const REF_WINDOWS = [
  { action: { type: 'build', plot: 0, tower: 'pea' }, from: 1, to: 401 },
  { action: { type: 'build', plot: 2, tower: 'scarecrow' }, from: 1, to: 401 },
  { action: { type: 'build', plot: 3, tower: 'lantern' }, from: 1, to: 401 },
  { action: { type: 'upgrade', plot: 0, level: 2 }, from: 493, to: 3107 },
  { action: { type: 'build', plot: 4, tower: 'mortar' }, from: 816, to: 3570 },
  { action: { type: 'upgrade', plot: 3, level: 2 }, from: 1202, to: 5054 },
  { action: { type: 'upgrade', plot: 0, level: 3 }, from: 2027, to: 5159 },
  { action: { type: 'specialize', plot: 0, spec: 'volley' }, from: 2405, to: 5145 },
  { action: { type: 'build', plot: 6, tower: 'mortar' }, from: 1586, to: 3982 },
  { action: { type: 'build', plot: 7, tower: 'pea' }, from: 1, to: 401 },
  { action: { type: 'upgrade', plot: 3, level: 3 }, from: 2871, to: 5654 },
  { action: { type: 'specialize', plot: 3, spec: 'chain' }, from: 3410, to: 6631 },
  { action: { type: 'upgrade', plot: 4, level: 2 }, from: 2917, to: 5619 },
  { action: { type: 'upgrade', plot: 4, level: 3 }, from: 4162, to: 7510 },
  { action: { type: 'specialize', plot: 4, spec: 'sticky' }, from: 4586, to: 7500 },
  { action: { type: 'build', plot: 8, tower: 'scarecrow' }, from: 187, to: 687 },
  { action: { type: 'build', plot: 5, tower: 'lantern' }, from: 602, to: 1203 },
  { action: { type: 'build', plot: 9, tower: 'lantern' }, from: 901, to: 1602 },
  { action: { type: 'build', plot: 10, tower: 'mortar' }, from: 2002, to: 4177 },
  { action: { type: 'upgrade', plot: 5, level: 2 }, from: 2934, to: 5147 },
  { action: { type: 'upgrade', plot: 5, level: 3 }, from: 4804, to: 6534 },
  { action: { type: 'specialize', plot: 5, spec: 'chain' }, from: 5089, to: 7238 },
  { action: { type: 'upgrade', plot: 6, level: 2 }, from: 3699, to: 5896 },
  { action: { type: 'upgrade', plot: 6, level: 3 }, from: 5141, to: 7410 },
  { action: { type: 'specialize', plot: 6, spec: 'cluster' }, from: 5581, to: 7102 },
  { action: { type: 'upgrade', plot: 8, level: 2 }, from: 1407, to: 2833 },
  { action: { type: 'upgrade', plot: 8, level: 3 }, from: 3594, to: 5525 },
  { action: { type: 'specialize', plot: 8, spec: 'veterans' }, from: 5485, to: 7524 },
  { action: { type: 'upgrade', plot: 9, level: 2 }, from: 3271, to: 5527 },
  { action: { type: 'upgrade', plot: 9, level: 3 }, from: 5289, to: 7261 },
  { action: { type: 'upgrade', plot: 10, level: 2 }, from: 4458, to: 6054 },
  { action: { type: 'upgrade', plot: 10, level: 3 }, from: 6511, to: 7360 },
  { action: { type: 'upgrade', plot: 7, level: 2 }, from: 2617, to: 4589 },
  { action: { type: 'upgrade', plot: 7, level: 3 }, from: 4752, to: 6282 },
  { action: { type: 'upgrade', plot: 2, level: 2 }, from: 2013, to: 3380 },
  { action: { type: 'upgrade', plot: 2, level: 3 }, from: 4047, to: 5629 },
  { action: { type: 'specialize', plot: 2, spec: 'veterans' }, from: 5783, to: 7410 },
  { action: { type: 'build', plot: 11, tower: 'lantern' }, from: 1203, to: 2346 },
];

const WEAK_WINDOWS = [
  { action: { type: 'build', plot: 0, tower: 'pea' }, from: 1, to: 201 },
  { action: { type: 'build', plot: 3, tower: 'pea' }, from: 1, to: 201 },
  { action: { type: 'build', plot: 5, tower: 'pea' }, from: 1, to: 201 },
  { action: { type: 'build', plot: 7, tower: 'pea' }, from: 1, to: 201 },
  { action: { type: 'build', plot: 4, tower: 'pea' }, from: 352, to: 621 },
  { action: { type: 'build', plot: 10, tower: 'pea' }, from: 352, to: 621 },
  { action: { type: 'build', plot: 6, tower: 'pea' }, from: 740, to: 1020 },
  { action: { type: 'build', plot: 9, tower: 'pea' }, from: 740, to: 1020 },
  { action: { type: 'upgrade', plot: 0, level: 2 }, from: 1543, to: 1823 },
  { action: { type: 'upgrade', plot: 3, level: 2 }, from: 1918, to: 2402 },
  { action: { type: 'upgrade', plot: 0, level: 3 }, from: 2328, to: 2624 },
  { action: { type: 'specialize', plot: 0, spec: 'volley' }, from: 3027, to: 4508 },
  { action: { type: 'upgrade', plot: 3, level: 3 }, from: 3032, to: 3902 },
  { action: { type: 'upgrade', plot: 5, level: 2 }, from: 2037, to: 2967 },
  { action: { type: 'upgrade', plot: 5, level: 3 }, from: 3622, to: 4512 },
  { action: { type: 'upgrade', plot: 7, level: 2 }, from: 2624, to: 3608 },
  { action: { type: 'upgrade', plot: 4, level: 2 }, from: 3624, to: 4335 },
  { action: { type: 'upgrade', plot: 10, level: 2 }, from: 4066, to: 5011 },
  { action: { type: 'upgrade', plot: 6, level: 2 }, from: 4637, to: 4915 },
  { action: { type: 'upgrade', plot: 9, level: 2 }, from: 4885, to: 5169 },
];

const REF_BUILD_STEP = 140;
const REF_BUILD_LEN = 45;

function expandWindows(windows, step, len) {
  const out = [];
  for (const w of windows) {
    for (let t = w.from; t <= w.to; t += step) {
      out.push({ fromTick: t, toTick: Math.min(w.to, t + len - 1), action: { ...w.action } });
    }
  }
  return out;
}

export function referenceRoute(playerIndex) {
  const out = expandWindows(REF_WINDOWS, REF_BUILD_STEP, REF_BUILD_LEN);
  for (let t = 500; t <= 8900; t += 90) out.push({ fromTick: t, toTick: t + 19, action: { type: 'cast', ability: 'downpour', x: 260, y: 200 } });
  for (let t = 500; t <= 8900; t += 90) out.push({ fromTick: t, toTick: t + 19, action: { type: 'cast', ability: 'hands', x: 260, y: 200 } });
  for (let t = 900; t <= 8900; t += 50) out.push({ fromTick: t, toTick: t + 14, action: { type: 'nextWave' } });
  out.push({ fromTick: 5, toTick: 5, action: { type: 'rally', plot: 2, x: 260, y: 200 } });
  return out;
}

export function weakRoute() {
  return WEAK_WINDOWS.map((w) => ({ fromTick: w.from, toTick: w.to, action: { ...w.action } }));
}

// ---------- self test ----------
function lcgCtx(seed) {
  let s = seed >>> 0;
  return {
    tick: 0,
    now: 0,
    random() { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; },
  };
}

function stepRoute(state, route, n, ctx, onAction) {
  for (const step of route) {
    if (step.fromTick > n) continue;
    if (n > step.toTick) continue;
    if (validateAction(state, state.selfId, step.action, ctx)) {
      state = applyAction(state, state.selfId, step.action, ctx);
      if (onAction) onAction(state);
    }
  }
  return state;
}

export function selfTest() {
  const result = {
    roadBound: { pass: false, detail: 'not run' },
    blockedStops: { pass: false, detail: 'not run' },
    coinsNonNegative: { pass: false, detail: 'not run' },
    huskSameSpot: { pass: false, detail: 'not run' },
    screenCap: { pass: false, detail: 'not run' },
  };
  const ctx = lcgCtx(20261201);
  let state = setup(ctx, ['player-1']);
  const route = referenceRoute(0);
  const errors = { road: [], blocked: [], coins: [], husk: [], cap: [] };
  let crackCount = 0, capMax = 0, ticksRun = 0;

  for (let n = 1; n <= 11000 && !state.result; n++) {
    ctx.tick = n;
    ctx.now = n * 100;
    const prev = new Map();
    for (const e of state.enemies) prev.set(e.id, { d: e.d, lane: e.lane, blocked: e.blockedBy !== null });
    state = applyAction(state, null, { type: 'tick' }, ctx);
    ticksRun = n;
    state = stepRoute(state, route, n, ctx);
    if (state.coins < -1e-9 && errors.coins.length < 3) errors.coins.push(`tick ${n}: coins ${state.coins}`);
    for (const e of state.enemies) {
      const p = roadAt(e.d);
      const ex = p.x + p.nx * e.lane, ey = p.y + p.ny * e.lane;
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || Math.hypot(e.x - ex, e.y - ey) > 0.001 || Math.abs(e.lane) > LANE_LIMIT + 1e-9) {
        if (errors.road.length < 3) errors.road.push(`tick ${n} enemy ${e.id} ${e.kind} at (${e.x.toFixed(1)},${e.y.toFixed(1)}) expected (${ex.toFixed(1)},${ey.toFixed(1)}) lane ${e.lane.toFixed(1)}`);
      }
      const before = prev.get(e.id);
      if (before && e.blockedBy !== null && Math.abs(before.d - e.d) > 1e-9 && errors.blocked.length < 3) {
        errors.blocked.push(`tick ${n} blocked enemy ${e.id} moved ${before.d.toFixed(2)} -> ${e.d.toFixed(2)}`);
      }
    }
    const kills = new Map();
    for (const ev of state.events) if (ev.kind === 'kill') kills.set(ev.enemyId, ev);
    for (const ev of state.events) {
      if (ev.kind !== 'crack') continue;
      crackCount += 1;
      const parent = kills.get(ev.enemyId);
      const child = state.enemies.find((e) => e.id === ev.childId);
      if (parent && child) {
        if (Math.hypot(parent.x - child.x, parent.y - child.y) > 0.001) {
          if (errors.husk.length < 3) errors.husk.push(`tick ${n}: child ${child.id} at (${child.x.toFixed(1)},${child.y.toFixed(1)}), parent died at (${parent.x.toFixed(1)},${parent.y.toFixed(1)})`);
        }
      } else if (!child) {
        if (errors.husk.length < 3) errors.husk.push(`tick ${n}: crack child ${ev.childId} missing`);
      }
    }
    const cap = capFor(Math.max(1, state.wave));
    const load = state.enemies.length + bossSegments(state);
    if ((load > cap || state.enemies.length > cap) && errors.cap.length < 3) errors.cap.push(`tick ${n} wave ${state.wave}: alive ${state.enemies.length} + boss segments = ${load} > cap ${cap}`);
    if (load > capMax) capMax = load;
  }

  // forced husk scenario, independent of the route run
  const hctx = lcgCtx(424242);
  const hs = setup(hctx, ['player-1']);
  hs.tick = 100;
  hs.events = [];
  const h3 = spawnAt(hs, 'husk', 3, 1, 700, 5);
  const d3 = h3.d, l3 = h3.lane;
  hs.tick = 101;
  damageEnemy(hs, h3, 9999, 'physical', 101, null);
  const h2 = hs.enemies.find((e) => e.kind === 'husk' && e.layer === 2);
  const d2 = h2 ? h2.d : NaN, l2 = h2 ? h2.lane : NaN;
  if (h2) damageEnemy(hs, h2, 9999, 'physical', 102, null);
  const h1 = hs.enemies.find((e) => e.kind === 'husk' && e.layer === 1);
  const forcedOk = !!h2 && !!h1 && Math.abs(d3 - d2) < 1e-9 && Math.abs(l3 - l2) < 1e-9 && Math.abs(h1.d - d3) < 1e-9 && Math.abs(h1.lane - l3) < 1e-9;

  result.roadBound = { pass: errors.road.length === 0, detail: errors.road.length ? errors.road.join('; ') : `checked ${ticksRun} ticks` };
  result.blockedStops = { pass: errors.blocked.length === 0, detail: errors.blocked.length ? errors.blocked.join('; ') : `checked ${ticksRun} ticks` };
  result.coinsNonNegative = { pass: errors.coins.length === 0, detail: errors.coins.length ? errors.coins.join('; ') : `coins >= 0 through tick ${state.tick}` };
  result.huskSameSpot = { pass: errors.husk.length === 0 && forcedOk, detail: (errors.husk.length ? errors.husk.join('; ') : `route cracks ${crackCount}`) + (forcedOk ? '; forced 3->2->1 same spot' : '; forced scenario failed') };
  result.screenCap = { pass: errors.cap.length === 0, detail: errors.cap.length ? errors.cap.join('; ') : `max alive+segments ${capMax} within caps` };
  return result;
}
