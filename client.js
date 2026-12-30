// Marrow Road — browser client. Fixed 960x540 stage, fixed 60 Hz step, logic ticks at meta.tickRate
// (one tick every 6 steps at 1x, every 3 at 2x) with interpolation between ticks. All rules live in logic.js;
// this file owns screens, input, interaction modes, event → feedback wiring and the test hook.
import * as L from './logic.js';
import { createRenderer } from './src/render.js';
import { createFx } from './src/fx.js';
import { createAudio } from './src/audio.js';
import { COPY } from './src/content.js';
import * as UI from './src/ui.js';

const W = 960, H = 540, STEP = 1000 / 60, STEPS_PER_TICK = 60 / L.meta.tickRate;
const KEY = 'arcade.marrow-road.';
const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('game'), g = canvas.getContext('2d');
const R = createRenderer(), fx = createFx(), audio = createAudio();
const params = new URLSearchParams(location.search);
// Motion comfort: the OS "reduce motion" setting (or ?motion=reduce) turns off screen shake, spawn squash
// and text zoom-pops; ?shake=0 or the pause-panel switch turns off shake alone.
const reducedMQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const reducedMotion = () => params.get('motion') === 'reduce' || !!reducedMQ?.matches;

// ---------- persistent prefs ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} },
};
const prefs = { shake: store.get('shake', true) !== false && params.get('shake') !== '0' };
const shakeOn = () => prefs.shake && !reducedMotion();
// Touch screens: prompts name the touch control instead of key caps. The last input decides, so a phone with a
// keyboard (or a laptop with a touch screen) shows whichever the player is using.
const touchMQ = window.matchMedia ? matchMedia('(hover: none) and (pointer: coarse)') : null;
let touchUI = !!touchMQ?.matches;
addEventListener('pointerdown', e => { touchUI = e.pointerType !== 'mouse'; }, { capture: true });
addEventListener('keydown', e => { if (e.isTrusted) touchUI = false; }, { capture: true });

// ---------- stage scaling (crisp, letterboxed) ----------
let scale = 1, dpr = 1, bg = null, bgKey = '', resizeQueued = false;
function resize() {
  resizeQueued = false;
  dpr = Math.min(3, window.devicePixelRatio || 1);
  scale = Math.min(innerWidth / W, innerHeight / H);
  const ox = Math.round((innerWidth - W * scale) / 2), oy = Math.round((innerHeight - H * scale) / 2);
  Object.assign(stage.style, { left: ox + 'px', top: oy + 'px', width: W * scale + 'px', height: H * scale + 'px' });
  $('ui-layer').style.transform = `scale(${scale})`;
  // small stages keep the corner mute button a usable size (Fitts): counter-scale it up to 2x. Grown past the
  // gap beside the next-wave button it would cover that button's right end, so there it sits just above it.
  const boost = Math.max(1, Math.min(2.5, 48 / (30 * scale))), nx = UI.LAYOUT.next;
  $('ui-layer').style.setProperty('--boost', boost.toFixed(3));
  $('ui-layer').style.setProperty('--mute-bottom', (8 + 34 * boost > W - nx.x - nx.w - 4 ? H - nx.y + 10 : 8) + 'px');
  const cw = Math.round(W * scale * dpr), ch = Math.round(H * scale * dpr);
  if (cw !== canvas.width || ch !== canvas.height) { canvas.width = cw; canvas.height = ch; bg = null; }
}
// resize events arrive in bursts while a window edge is dragged: apply them once per frame
addEventListener('resize', () => { if (!resizeQueued) { resizeQueued = true; requestAnimationFrame(resize); } }); resize();
function background(S) {
  const key = canvas.width + 'x' + canvas.height;
  if (bg && bgKey === key) return bg;
  bg = document.createElement('canvas'); bg.width = canvas.width; bg.height = canvas.height; bgKey = key;
  const b = bg.getContext('2d'); b.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  try { R.drawBackground(b, S); } catch (e) { console.error(e); b.fillStyle = '#8fbf5a'; b.fillRect(0, 0, W, H); }
  return bg;
}

// ---------- game state ----------
let seed = (Math.random() * 2 ** 32) >>> 0;
const ctx = { tick: 0, now: 0, random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; } };
let state, view, lastEvent = 0;
let screen = 'loading', paused = false, speed = 1;
let acc = 0, sub = 0, lastFrame = performance.now(), now = 0, fps = 60, fpsN = 0, fpsT = 0;
// worldT is the presentation clock for the battlefield: it stops while paused and during hitstop
let worldT = 0;
const prevPos = new Map(), hitAt = new Map(), fireAt = new Map(), towerAnim = new Map(), ghosts = new Map(), towerRef = [];
const ui = {
  mouse: { x: -99, y: -99, inside: false }, hoverPlot: -1, hoverHud: null, hoverItem: null,
  menu: null, menuPlot: -1, menuT: 0, closing: null, mode: 'idle', targeting: null, drag: null,
  intros: [], banners: [], chain: 0, chainAt: -9, lastKillTick: -99, shake: 0, lifeHitAt: -9, coinBumpAt: -9,
  shownCoins: 0, readyFlash: {}, wasReady: {}, resultAt: null,
  // keyboard focus model: kbd is true while the keyboard drives the cursor (any pointer move clears it)
  kbd: false, focus: -1, freezeUntil: 0, grade: [255, 255, 255],
};
// section timings (ms, smoothed) and a ring of frame times for percentiles; read by getStats and ?perf
const perf = { logic: 0, world: 0, fx: 0, ui: 0, frames: new Float32Array(240), fi: 0, fn: 0, long: 0 };
const ema = (k, v) => { perf[k] += (v - perf[k]) * 0.1; };

// ---------- first-run coach: four steps, each waits for the player to do the real thing ----------
const COACH_STEPS = ['build', 'wave', 'upgrade', 'cast'];
const coachSaved = params.get('coach') === '1' ? [] : params.get('coach') === '0' ? 'done' : store.get('coach', []);
const coach = { done: new Set(Array.isArray(coachSaved) ? coachSaved.filter(s => COACH_STEPS.includes(s)) : COACH_STEPS), cur: null, t0: 0, okAt: -9 };
function coachMark(id) {
  if (coach.done.has(id)) return;
  coach.done.add(id); store.set('coach', coach.done.size >= COACH_STEPS.length ? 'done' : [...coach.done]);
  if (coach.cur?.id === id) { coach.okAt = now; coach.cur = null; audio.play('star', { chain: coach.done.size }); }
}
function coachSkip() { for (const s of COACH_STEPS) coach.done.add(s); store.set('coach', 'done'); coach.cur = null; audio.play('ui_click'); announce('Tips hidden.'); }
// pests already introduced in any earlier run: a pest's first-ever card stays longer and holds 2x speed at 1x
const rawSeen = store.get('seen', []);
const seenPests = new Set(Array.isArray(rawSeen) ? rawSeen.filter(x => typeof x === 'string') : []);

function newGame() {
  ctx.tick = 0; ctx.now = 0;
  state = L.setup(ctx, ['player-1']);
  lastEvent = 0; sub = 0; acc = 0; paused = false;
  prevPos.clear(); hitAt.clear(); fireAt.clear(); towerAnim.clear(); ghosts.clear(); towerRef.length = 0;
  Object.assign(ui, { menu: null, menuPlot: -1, closing: null, mode: 'idle', targeting: null, drag: null, intros: [], banners: [],
    chain: 0, chainBest: 0, chainAt: -9, lastKillTick: -99, shake: 0, shownCoins: state.coins, readyFlash: {}, wasReady: {}, resultAt: null,
    kbd: false, focus: -1, freezeUntil: 0 });
  coach.cur = null;
  fx.clear();
  refresh(); drainEvents();
}
const refresh = () => { view = L.viewFor(state, state.selfId, ctx); };

function send(action) {
  if (!state || state.result && action.type !== 'restart') return false;
  ctx.now = ctx.tick * 1000 / L.meta.tickRate;
  if (!L.validateAction(state, state.selfId, action, ctx)) return false;
  state = L.applyAction(state, state.selfId, action, ctx);
  refresh(); drainEvents(); return true;
}
const canDo = action => !!state && !state.result && L.validateAction(state, state.selfId, action, ctx);

function logicTick() {
  const t0 = performance.now();
  for (const e of state.enemies) prevPos.set(e.id, [e.x, e.y]);
  for (const gd of state.guards) prevPos.set('g' + gd.id, [gd.x, gd.y]);
  ctx.tick++; ctx.now = ctx.tick * 1000 / L.meta.tickRate;
  state = L.applyAction(state, null, { type: 'tick' }, ctx);
  refresh(); drainEvents();
  ema('logic', performance.now() - t0);
  if (ctx.tick % 50 === 0) {
    const alive = new Set(state.enemies.map(e => e.id)); for (const k of prevPos.keys()) if (typeof k === 'number' && !alive.has(k)) prevPos.delete(k);
    for (const [k, t] of hitAt) if (now - t > 1) hitAt.delete(k);
  }
}

// ---------- events → feedback ----------
const FIRE_SOUND = { pea: 'fire_pea', lantern: 'fire_lantern', mortar: 'fire_mortar', scarecrow: 'crow' };
const SPEC_SOUND = { sniper: 'fire_snipe', chain: 'fire_chain' };
const huskWave = () => L.config.huskFirstWave ?? 10;
const panOf = x => Math.max(-1, Math.min(1, (x - W / 2) / (W / 2))) * 0.6;
// Hitstop: the battlefield (logic ticks, effects, world animation clock) holds for a beat on the heaviest
// moments only: boss arrival, segment shed, the caterpillar bursting, every tenth chain link. Presentation
// only: the same ticks run afterwards, so rules and replays are untouched.
function hitstop(ms) { if (screen === 'game') ui.freezeUntil = Math.max(ui.freezeUntil, now + ms / 1000); }
function buzz(pattern) { if (!audio.muted && !reducedMotion() && navigator.vibrate && navigator.userActivation?.hasBeenActive) try { navigator.vibrate(pattern); } catch {} }
// Screen-reader announcements (a polite live region); also the text alternative for key audio cues.
let lastSay = '', lastSayAt = -9;
function announce(text, minGap = 0) {
  if (!text || (text === lastSay && now - lastSayAt < 2) || now - lastSayAt < minGap) return;
  lastSay = text; lastSayAt = now; const el = $('sr'); if (el) el.textContent = text;
}
function replay(toTick) {
  const route = L.referenceRoute(0), end = Math.min(toTick, 9999);
  while (ctx.tick < end && !state.result) {
    ctx.tick++; ctx.now = ctx.tick * 1000 / L.meta.tickRate;
    state = L.applyAction(state, null, { type: 'tick' }, ctx);
    for (const s of route) if (ctx.tick >= s.fromTick && ctx.tick <= s.toTick && L.validateAction(state, state.selfId, s.action, ctx)) state = L.applyAction(state, state.selfId, s.action, ctx);
    lastEvent = state.events.at(-1)?.id ?? lastEvent;
  }
  prevPos.clear(); refresh(); ui.shownCoins = state.coins;
  if (screen === 'game') audio.setMusic(state.result ? 0 : state.wave >= state.waveCount ? 3 : state.wave >= huskWave() ? 2 : 1);
  if (screen === 'game' && state.result) ui.resultAt = now + 0.6;
  return ctx.tick;
}
function drainEvents() {
  for (const ev of state.events) {
    if (ev.id <= lastEvent) continue;
    lastEvent = ev.id;
    try { onEvent(ev); } catch (e) { console.error(e); }
  }
}
function onEvent(ev) {
  if (screen !== 'game') { // attract mode behind the title: quiet world feedback only
    if (ev.kind === 'kill') fx.add('pop', ev.x, ev.y, { size: 1, chain: 0 });
    else if (ev.kind === 'hit') fx.add('hit', ev.x, ev.y, { dmgType: ev.dmgType });
    else if (ev.kind === 'fire') fireAt.set(ev.plot, now);
    return;
  }
  switch (ev.kind) {
    case 'intro': {
      const first = !seenPests.has(ev.enemy);
      if (first) { seenPests.add(ev.enemy); store.set('seen', [...seenPests]); }
      ui.intros.push({ kind: ev.enemy, t0: null, first, life: first ? 8 : 5.5 });
      break;
    }
    case 'spawn': if (ev.enemy !== 'aphid') fx.add('dust', ev.x, ev.y); break;
    case 'fire': fireAt.set(ev.plot, now); audio.play(SPEC_SOUND[ev.spec] ?? FIRE_SOUND[ev.tower] ?? 'fire_pea', { pan: panOf(ev.x) }); break;
    case 'hit': {
      hitAt.set(ev.enemyId, now);
      const e = state.enemies.find(e => e.id === ev.enemyId);
      fx.add('hit', ev.x, ev.y, { dmgType: ev.dmgType });
      audio.play(e && e.armour > 0 && ev.dmgType === 'physical' ? 'hit_armour' : 'hit', { pan: panOf(ev.x) });
      if (ev.dmgType === 'splash') fx.add('boom', ev.x, ev.y, { r: 20 });
      break;
    }
    case 'kill': {
      prevPos.delete(ev.enemyId);
      let chain = 0;
      if (ev.wave >= huskWave()) {
        ui.chain = ev.tick - ui.lastKillTick <= 4 ? ui.chain + 1 : 1; ui.lastKillTick = ev.tick; chain = ui.chain;
        ui.chainBest = Math.max(ui.chainBest, chain);
        if (chain >= 2) { ui.chainAt = now; if (chain === 3 || chain % 5 === 0) fx.add('chain', ev.x, ev.y - 18, { n: chain }); }
        if (chain >= 10) ui.shake = Math.min(1, ui.shake + 0.22);
        if (chain >= 10 && chain % 10 === 0) hitstop(60);
      }
      const big = ev.enemy === 'caterpillar' ? 3 : ev.enemy === 'snail' || ev.layer === 3 ? 1.4 : ev.enemy === 'aphid' ? 0.5 : 1;
      fx.add('pop', ev.x, ev.y, { size: big, chain });
      audio.play('pop', { chain, pan: panOf(ev.x) });
      if (ev.bounty > 0) fx.add('coin', ev.x, ev.y, { to: UI.LAYOUT.purse, value: ev.bounty, onArrive: () => { ui.coinBumpAt = now; audio.play('coin', { volume: 0.5 }); } });
      if (ev.enemy === 'caterpillar') { ui.shake = 1; hitstop(140); buzz([60, 40, 90]); ui.banners.push({ text: 'The caterpillar bursts!', t0: now, big: true, color: '#f2c230' }); }
      break;
    }
    case 'crack': fx.add('crack', ev.x, ev.y, { layer: ev.layer }); audio.play('crack', { pan: panOf(ev.x) }); break;
    case 'segment': fx.add('crack', ev.x, ev.y, { layer: 3 }); audio.play('crack'); ui.shake = Math.min(1, ui.shake + 0.3); hitstop(50); break;
    case 'surface': fx.add('surface', ev.x, ev.y); audio.play('surface', { pan: panOf(ev.x) }); break;
    case 'leak':
      fx.add('leak', Math.min(ev.x, 940), ev.y); audio.play('leak'); ui.lifeHitAt = now; fx.add('text', 60, 46, { text: `-${ev.lives}`, color: '#d0453a' });
      buzz(30); announce(`A pest reached the fair. ${state.lives} lives left.`, 1.5);
      break;
    case 'build': case 'upgrade': case 'specialize': {
      towerAnim.set(ev.plot, { type: ev.kind, t0: now }); ghosts.delete(ev.plot);
      fx.add(ev.kind === 'build' ? 'build' : 'upgrade', ev.x, ev.y); audio.play(ev.kind, { pan: panOf(ev.x) });
      coachMark(ev.kind === 'build' ? 'build' : 'upgrade');
      break;
    }
    case 'sell': {
      const t = towerRef[ev.plot]; if (t) ghosts.set(ev.plot, { t, t0: now });
      fx.add('sell', ev.x, ev.y); audio.play('sell');
      if (ev.refund) fx.add('coin', ev.x, ev.y, { to: UI.LAYOUT.purse, value: ev.refund, onArrive: () => { ui.coinBumpAt = now; } });
      break;
    }
    case 'rally': fx.add('dust', ev.x, ev.y); audio.play('ui_click'); break;
    case 'guardDown': fx.add('dust', ev.x, ev.y); audio.play('guard_down', { pan: panOf(ev.x) }); break;
    case 'guardUp': fx.add('dust', ev.x, ev.y); break;
    case 'block': audio.play('guard_hit', { volume: 0.5, pan: panOf(ev.x) }); break;
    case 'cast':
      if (ev.ability === 'downpour') { fx.add('rain', ev.x, ev.y, { r: ev.r ?? view.static.abilities.downpour.radius }); audio.play('cast_downpour'); }
      else { fx.add('hands', ev.x, ev.y); audio.play('cast_hands'); }
      coachMark('cast');
      break;
    case 'waveStart': {
      audio.play('wave_horn');
      const boss = ev.wave === state.waveCount;
      ui.banners.push(boss ? { text: 'Final wave', sub: 'Something long is crawling up the road…', t0: now, big: true, color: '#d0453a' } : { text: `Wave ${ev.wave}`, sub: ev.wave === huskWave() ? 'The husks are coming. Chains count now.' : null, t0: now });
      if (ev.bonus > 0) { fx.add('text', 840, 482, { text: `+${ev.bonus}`, color: '#f2c230' }); fx.add('coin', 840, 500, { to: UI.LAYOUT.purse, value: ev.bonus, onArrive: () => { ui.coinBumpAt = now; } }); }
      audio.setMusic(boss ? 3 : ev.wave >= huskWave() ? 2 : 1);
      coachMark('wave'); announce(boss ? 'Final wave: the Great Caterpillar is coming.' : `Wave ${ev.wave} begins.`);
      break;
    }
    case 'waveClear': audio.play('wave_clear'); if (ev.bonus) fx.add('text', 140, 46, { text: `+${ev.bonus}`, color: '#f2c230' }); break;
    case 'bossArrive': audio.play('boss'); ui.shake = Math.min(1, ui.shake + 0.6); hitstop(90); buzz([40, 60, 40]); break;
    case 'win': case 'loss':
      ui.resultAt = now + (ev.kind === 'win' ? 1.6 : 1.2); audio.setMusic(0);
      audio.play(ev.kind === 'win' ? 'victory' : 'defeat');
      break;
  }
}

// ---------- screens ----------
const screens = ['loader', 'title', 'how', 'paused', 'result'];
function show(id) { for (const s of screens) $(s).hidden = s !== id; }
function setScreen(s) {
  screen = s;
  show(s === 'loading' ? 'loader' : s === 'game' ? (paused ? 'paused' : null) : s);
  $('mute').hidden = s === 'loading';
  canvas.className = '';
}
function loadBest() {
  const b = store.get('best', null);
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  if (!Number.isInteger(b.stars) || b.stars < 0 || b.stars > 3 || !Number.isFinite(b.score) || !Number.isFinite(b.wave)) return null;
  return b;
}
function bestText() {
  const b = loadBest();
  if (!b) return 'No harvest saved yet.';
  return b.stars ? `Best: ${'★'.repeat(b.stars)}${'☆'.repeat(3 - b.stars)}  ·  ${b.score} points` : `Best: reached wave ${b.wave}`;
}
function attract() { newGame(); replay(2080); }
function toTitle() { audio.setMusic(0); paused = false; attract(); setScreen('title'); $('title-best').textContent = bestText(); focusDom('start'); }
function startGame(viaKeys) {
  audio.unlock(); newGame(); setScreen('game'); audio.setMusic(1); audio.play('ui_click');
  canvas.focus({ preventScroll: true });
  if (viaKeys === true) setFocus(plotsByX()[0]);
  else announce('The road is open. Click a plot, or press Tab to pick one with the keyboard.');
}
function setPaused(p) {
  if (screen !== 'game' || state.result) return;
  clearPauseArm();
  paused = p; show(p ? 'paused' : null); audio.setPaused(p); if (p) { cancelDrag(); closeMenu(); }
  if (p) { syncShakeButton(); focusDom('resume'); } else canvas.focus({ preventScroll: true });
  announce(p ? 'Paused.' : 'Resumed.');
}
// programmatic focus for keyboard and screen-reader users (no ring after a mouse click: :focus-visible rules)
function focusDom(id) { try { $(id)?.focus({ preventScroll: true }); } catch {} }
function showResult() {
  ui.resultAt = null; cancelDrag();
  const win = state.result === 'win', stars = win ? state.stars : 0;
  $('result-title').textContent = win ? 'The fair is saved!' : 'The pests broke through';
  $('result-line').textContent = win ? COPY.results['win' + stars] : COPY.results.loss;
  const st = state.stats || {};
  $('result-stats').innerHTML = '';
  // chains only exist from the husk wave on: an earlier ending has no chain to report
  for (const [k, v] of [['Wave', `${state.wave} / ${state.waveCount}`], ['Lives left', state.lives], ['Pests popped', st.kills ?? 0], ...(ui.chainBest >= 2 ? [['Best chain', ui.chainBest]] : []), ['Score', state.score]]) {
    const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; $('result-stats').append(dt, dd);
  }
  const spans = $('stars').children;
  for (let i = 0; i < 3; i++) { spans[i].className = ''; spans[i].style.animationDelay = (0.25 + i * 0.3) + 's'; }
  for (let i = 0; i < stars; i++) { spans[i].className = 'on'; setTimeout(() => { if (screen === 'result') audio.play('star', { chain: i * 2 }); }, 250 + i * 300); }
  const prev = loadBest(), score = win ? state.score : 0;
  const better = !prev || (win && (!prev.stars || stars > prev.stars || (stars === prev.stars && score > prev.score))) || (!win && !prev.stars && state.wave > prev.wave);
  if (better) store.set('best', { stars, score, wave: state.wave });
  $('result-best').textContent = better ? 'New best!' : bestText();
  // a loss ends on something to try next time: one of the game's tips, never about a pest this player has not met
  const unmet = ['snail', 'mole', 'husk'].filter(k => !seenPests.has(k)), tips = COPY.tips.filter(t => !unmet.some(k => t.toLowerCase().includes(k)));
  $('result-tip').hidden = win; $('result-tip').textContent = win ? '' : `Tip: ${tips[(Math.random() * tips.length) | 0]}`;
  setScreen('result'); focusDom('again');
  announce(`${$('result-title').textContent} ${$('result-line').textContent} Wave ${state.wave}, ${state.lives} lives left, score ${state.score}. ${$('result-tip').textContent}`);
}

// ---------- interaction ----------
const S = () => view.static;
function toStage(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; }
function plotAt(x, y) { const s = S(); for (let i = 0; i < s.plots.length; i++) if (Math.hypot(x - s.plots[i].x, y - s.plots[i].y) <= s.plotRadius + 4) return i; return -1; }
function flagAt(x, y) {
  const r = touchUI ? 24 : 15;
  for (const t of state.towers) if (t && t.kind === 'scarecrow' && t.rally && Math.hypot(x - (t.rally.x + 5), y - (t.rally.y - 18)) <= r) return t.plot;
  return -1;
}
function cancelDrag() {
  if (!ui.drag && ui.mode !== 'drag') return;
  ui.drag = null;
  if (ui.mode === 'drag') ui.mode = 'idle';
  canvas.className = '';
}
function openMenu(plot) {
  if (ui.menuPlot === plot && ui.menu) return;
  cancelDrag();
  ui.menuPlot = plot; ui.menuT = now; ui.closing = null; ui.mode = 'menu'; ui.menu = UI.menuItems(view, plot);
  audio.play('menu_open');
}
function closeMenu(silent) {
  if (ui.menu) { ui.closing = { plot: ui.menuPlot, menu: ui.menu, t0: now }; if (!silent) audio.play('menu_close'); }
  cancelDrag();
  ui.menu = null; ui.menuPlot = -1; ui.hoverItem = null; if (ui.mode === 'menu' || ui.mode === 'rallyPick') ui.mode = 'idle';
}
function startTargeting(id) {
  if (screen !== 'game' || paused || state.result) return;
  const st = view.abilities[id];
  if (st.readyTick > view.tick) { audio.play('ui_deny'); announce(`${S().abilities[id].name} is not ready: ${Math.ceil((st.readyTick - view.tick) / 10)} seconds.`); return; }
  cancelDrag(); closeMenu(true); ui.mode = 'target'; ui.targeting = id; audio.play('ui_click');
  if (ui.kbd || !ui.mouse.inside) kbdCursorStart();
}
function cancelMode() { if (ui.mode === 'drag') cancelDrag(); else if (ui.mode === 'target') { ui.targeting = null; ui.mode = 'idle'; } else if (ui.menu) closeMenu(); else if (ui.mode === 'rallyPick') ui.mode = 'idle'; }
// touch players have no Esc or right-click: aiming and flag placing show a Cancel button beside the abilities
const touchCancelShown = () => touchUI && !ui.kbd && (ui.mode === 'target' || ui.mode === 'rallyPick');
function toggleSpeed() { speed = speed === 2 ? 1 : 2; audio.play('ui_click'); announce(`Speed ${speed}x.`); }
function callWave() { if (send({ type: 'nextWave' })) audio.play('ui_click'); else audio.play('ui_deny'); }
function doItem(it) {
  if (it.type === 'rally') { ui.mode = 'rallyPick'; ui.rallyPlot = ui.menuPlot; ui.menu = null; ui.menuPlot = -1; audio.play('ui_click'); if (ui.kbd) kbdCursorStart(); return; }
  if (!it.ok || !send(it.action)) { audio.play('ui_deny'); fx.add('text', it.x, it.y - 28, { text: 'Not enough coins', color: '#d0453a' }); announce('Not enough coins.'); return; }
  closeMenu(true);
  if (ui.kbd && it.action?.plot != null) announce(describePlot(it.action.plot).replace(/ Enter.*$/, '.'));
}
// cast an ability or plant a rally flag at a stage point (pointer click or keyboard cursor)
function placeAt(p) {
  if (ui.mode === 'target') {
    if (send({ type: 'cast', ability: ui.targeting, x: Math.round(p.x), y: Math.round(p.y) })) { ui.mode = 'idle'; ui.targeting = null; } else { audio.play('ui_deny'); announce('Cast on the road.'); }
  } else if (ui.mode === 'rallyPick') {
    if (send({ type: 'rally', plot: ui.rallyPlot, x: Math.round(p.x), y: Math.round(p.y) })) { ui.mode = 'idle'; announce('Guards moved.'); } else { audio.play('ui_deny'); announce('Place the flag on the road, inside the ring.'); }
  }
}
// on small stages (phones) the HUD buttons get a few logical pixels of extra hit area (Fitts)
const hudSlop = () => scale < 0.8 ? Math.round(8 * (0.8 - scale) / 0.8) + 4 : 0;
// touch has no hover: the first tap on a ring item shows its card and range (`picked` is the item selected before
// this tap; undefined for a mouse), a second tap on it buys. The rally item needs no confirmation.
function pointerDown(p, button, picked, pointerId) {
  if (ui.drag && pointerId !== ui.drag.pointerId) return;
  if (screen !== 'game' || paused || state.result) return;
  audio.unlock();
  if (button === 2) { cancelMode(); return; }
  if (touchCancelShown() && UI.inRect(UI.LAYOUT.cancel, p.x, p.y, hudSlop())) { cancelMode(); audio.play('ui_click'); return; }
  const hud = UI.hudHit(view, p.x, p.y, hudSlop());
  if (hud === 'speed') return toggleSpeed();
  if (hud === 'pause') return setPaused(true);
  if (hud === 'next') return callWave();
  if (hud === 'downpour' || hud === 'hands') return ui.mode === 'target' && ui.targeting === hud ? cancelMode() : startTargeting(hud);
  if (ui.mode === 'target' || ui.mode === 'rallyPick') return placeAt(p);
  if (ui.menu) {
    const it = UI.hitItem(ui.menu, p.x, p.y);
    if (it && picked !== undefined && it.type !== 'rally' && it.id !== picked) { ui.hoverItem = it.id; announce(describeItem(it)); return; }
    if (it) return doItem(it);
  }
  const flag = flagAt(p.x, p.y);
  if (flag >= 0) { closeMenu(true); ui.mode = 'drag'; ui.drag = { plot: flag, x: p.x, y: p.y, sx: p.x, sy: p.y, pointerId }; canvas.className = 'grab'; return; }
  const plot = plotAt(p.x, p.y);
  if (plot >= 0) { if (ui.menuPlot === plot) closeMenu(); else { closeMenu(true); openMenu(plot); } return; }
  closeMenu();
}
function pointerUp(p, pointerId) {
  if (ui.mode !== 'drag' || !ui.drag || pointerId !== ui.drag.pointerId) return;
  const d = ui.drag; ui.drag = null; ui.mode = 'idle'; canvas.className = '';
  if (Math.hypot(p.x - d.sx, p.y - d.sy) < 6) { openMenu(d.plot); return; }
  if (!send({ type: 'rally', plot: d.plot, x: Math.round(p.x), y: Math.round(p.y) })) audio.play('ui_deny');
}
function pointerMove(p, pointerId) {
  if (ui.drag && pointerId !== ui.drag.pointerId) return;
  // a real pointer move hands control back to the mouse (synthetic zero-distance moves do not)
  if (ui.kbd && Math.hypot(p.x - (ui.ptr?.x ?? -999), p.y - (ui.ptr?.y ?? -999)) > 2) ui.kbd = false;
  ui.ptr = { x: p.x, y: p.y };
  if (ui.kbd) return;
  ui.mouse.x = p.x; ui.mouse.y = p.y; ui.mouse.inside = true;
  if (screen !== 'game' || !view) return;
  if (ui.drag) { ui.drag.x = p.x; ui.drag.y = p.y; return; }
  const hud = UI.hudHit(view, p.x, p.y, hudSlop());
  if (hud !== ui.hoverHud && hud && hud !== 'bar') audio.play('ui_hover');
  ui.hoverHud = hud;
  const it = ui.menu ? UI.hitItem(ui.menu, p.x, p.y) : null;
  if ((it?.id ?? null) !== ui.hoverItem && it) audio.play('ui_hover');
  ui.hoverItem = it?.id ?? null;
  const plot = hud ? -1 : plotAt(p.x, p.y);
  ui.hoverPlot = plot;
  const flag = flagAt(p.x, p.y);
  canvas.className = ui.mode === 'target' || ui.mode === 'rallyPick' ? 'target' : (hud && hud !== 'bar') || it || plot >= 0 || flag >= 0 ? 'pointer' : '';
}
canvas.addEventListener('pointerdown', e => { if (ui.drag && e.pointerId !== ui.drag.pointerId) return; ui.kbd = false; const picked = e.pointerType === 'mouse' ? undefined : ui.hoverItem, p = toStage(e); pointerMove(p, e.pointerId); canvas.setPointerCapture?.(e.pointerId); pointerDown(p, e.button, picked, e.pointerId); });
canvas.addEventListener('pointermove', e => pointerMove(toStage(e), e.pointerId));
canvas.addEventListener('pointerup', e => pointerUp(toStage(e), e.pointerId));
canvas.addEventListener('pointercancel', e => { if (ui.drag?.pointerId === e.pointerId) cancelDrag(); });
canvas.addEventListener('lostpointercapture', e => { if (ui.drag?.pointerId === e.pointerId) cancelDrag(); });
canvas.addEventListener('pointerleave', () => { if (ui.kbd) return; ui.mouse.inside = false; ui.hoverPlot = -1; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// ---------- keyboard focus model ----------
// Tab / Shift+Tab walk the plots left to right; arrows jump to the nearest plot in that direction. Enter (or E)
// opens the plot's ring; in the ring each arrow takes the item that sits on that side, Enter buys it.
// Casting (1/2) and moving a rally flag use a keyboard cursor: arrows move it (Shift = big steps), Enter
// places it, Esc backs out one level. Every focus change is announced to screen readers.
let plotOrder = null;
const plotsByX = () => plotOrder ??= S().plots.map((_, i) => i).sort((a, b) => S().plots[a].x - S().plots[b].x || S().plots[a].y - S().plots[b].y);
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
function pickDir(from, cands, dx, dy) {
  let best = null, bestScore = Infinity;
  for (const c of cands) {
    const vx = c.x - from.x, vy = c.y - from.y, along = vx * dx + vy * dy;
    if (along <= 4) continue;
    const score = along + Math.abs(vx * dy - vy * dx) * 2.2;
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return best;
}
function towerName(t) { return t.spec ? COPY.specs[t.spec]?.name ?? t.spec : COPY.towers[t.kind]?.name ?? t.kind; }
function describePlot(i) {
  const t = view.towers[i];
  return t ? `Plot ${i + 1}: ${towerName(t)}, level ${t.level}. Enter to upgrade or sell.` : `Plot ${i + 1}, empty. Enter to build.`;
}
function describeItem(it) {
  const cost = it.ok ? `, ${it.cost} coins` : `, ${it.cost} coins, not enough coins`;
  if (it.type === 'build') return `Build ${COPY.towers[it.kind].name}${cost}. ${COPY.towers[it.kind].role}.`;
  if (it.type === 'upgrade') return `Upgrade to level ${it.preview.level}${cost}.`;
  if (it.type === 'spec') return `Specialise as ${COPY.specs[it.spec].name}${cost}. ${COPY.specs[it.spec].blurb}`;
  if (it.type === 'sell') return `Sell for ${it.cost} coins.`;
  return 'Move guards: place the flag on the road.';
}
function setFocus(i) {
  if (i == null || i < 0) return;
  ui.kbd = true; ui.focus = i; ui.hoverPlot = i; ui.hoverHud = null;
  audio.play('ui_hover'); announce(describePlot(i));
}
function focusItem(it) { if (!it) return; ui.kbd = true; ui.hoverItem = it.id; audio.play('ui_hover'); announce(describeItem(it)); }
function nearestRoadPoint(x, y) {
  const road = S().road; let best = [x, y], m = Infinity;
  for (let i = 1; i < road.length; i++) {
    const [ax, ay] = road[i - 1], [bx, by] = road[i], dx = bx - ax, dy = by - ay;
    const t = clampN(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1), px = ax + t * dx, py = ay + t * dy, d = Math.hypot(x - px, y - py);
    if (d < m) { m = d; best = [px, py]; }
  }
  return best;
}
// where the keyboard cursor starts: the flag's own spot for a rally, else the road at the leading pest,
// else the road beside the focused plot, else the middle of the road
function kbdCursorStart() {
  let p;
  const t = ui.mode === 'rallyPick' ? view.towers[ui.rallyPlot] : null;
  if (t?.rally) p = [t.rally.x, t.rally.y];
  else {
    const lead = state.enemies.reduce((a, e) => !e.burrowed && (!a || e.d > a.d) ? e : a, null);
    const s = S(), from = lead ? [lead.x, lead.y] : ui.focus >= 0 ? [s.plots[ui.focus].x, s.plots[ui.focus].y] : s.road[s.road.length >> 1];
    p = nearestRoadPoint(Math.max(90, from[0]), from[1]); // a pest still at the entry is aimed a little way in
  }
  Object.assign(ui.mouse, { x: clampN(Math.round(p[0]), 8, W - 8), y: clampN(Math.round(p[1]), 44, H - 8), inside: true }); ui.kbd = true;
  announce(ui.mode === 'rallyPick' ? 'Move the flag with the arrow keys, Enter to place it, Escape to cancel.' : `${S().abilities[ui.targeting].name}: aim with the arrow keys, Enter to cast, Escape to cancel.`);
}
const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function gameKey(k, shift) {
  const dir = DIRS[k];
  if (k === 'Escape') { if (ui.mode === 'idle' && !ui.menu) { ui.kbd = false; ui.hoverPlot = -1; } else cancelMode(); return true; }
  if (k === 'KeyF') { toggleSpeed(); return true; }
  if (k === 'KeyN') { callWave(); return true; }
  if (k === 'Digit1' || k === 'KeyQ') { startTargeting('downpour'); return true; }
  if (k === 'Digit2' || k === 'KeyW') { startTargeting('hands'); return true; }
  if (ui.mode === 'target' || ui.mode === 'rallyPick') {
    if (!ui.kbd) { if (dir || k === 'Enter') kbdCursorStart(); return !!dir; }
    if (dir) { const st = shift ? 30 : 10; ui.mouse.x = clampN(ui.mouse.x + dir[0] * st, 4, W - 4); ui.mouse.y = clampN(ui.mouse.y + dir[1] * st, 40, H - 4); return true; }
    if (k === 'Enter' || k === 'KeyE') { placeAt(ui.mouse); return true; }
    return false;
  }
  if (ui.menu) {
    const items = ui.menu.items, cur = items.findIndex(i => i.id === ui.hoverItem);
    if (dir) { const it = pickDir(ui.menu.center, items, dir[0], dir[1]); if (it) focusItem(it); return true; }
    if (k === 'Tab') { focusItem(items[(cur + (shift ? -1 : 1) + items.length) % items.length]); return true; }
    if (k === 'Enter' || k === 'KeyE') { if (cur < 0) focusItem(items[0]); else doItem(items[cur]); return true; }
    return false;
  }
  if (dir || k === 'Tab') {
    const order = plotsByX();
    if (!ui.kbd || ui.focus < 0) { setFocus(ui.focus >= 0 ? ui.focus : order[0]); return true; }
    if (k === 'Tab') { setFocus(order[(order.indexOf(ui.focus) + (shift ? -1 : 1) + order.length) % order.length]); return true; }
    const s = S(), next = pickDir(s.plots[ui.focus], s.plots.map((p, i) => ({ x: p.x, y: p.y, i })), dir[0], dir[1]);
    if (next) setFocus(next.i); else audio.play('ui_deny');
    return true;
  }
  if (k === 'Enter' || k === 'KeyE') {
    if (!ui.kbd || ui.focus < 0) { setFocus(ui.focus >= 0 ? ui.focus : plotsByX()[0]); return true; }
    const f = ui.focus; ui.hoverPlot = f; openMenu(f); ui.kbd = true;
    focusItem(ui.menu.items.find(i => i.ok) ?? ui.menu.items[0]);
    return true;
  }
  return false;
}
addEventListener('keydown', e => {
  const k = e.code, onButton = e.target instanceof HTMLButtonElement;
  const cursorMode = screen === 'game' && !paused && (ui.mode === 'target' || ui.mode === 'rallyPick');
  if (e.repeat && !(cursorMode && DIRS[k])) return;
  if (k === 'KeyM') { toggleMute(); return; }
  if (onButton && (k === 'Enter' || k === 'Space' || k === 'NumpadEnter')) return; // the focused button handles its own activation
  if ((screen === 'title' || screen === 'result') && k === 'Enter') { startGame(true); return; }
  if (screen !== 'game') { if (k === 'Escape' && screen === 'how') toTitle(); return; }
  if (k === 'Space' || k === 'KeyP') { e.preventDefault(); setPaused(!paused); return; }
  if (paused) { if (k === 'Escape') setPaused(false); return; }
  if (state.result || e.ctrlKey || e.metaKey || e.altKey) return;
  if (gameKey(k, e.shiftKey)) e.preventDefault();
});
addEventListener('blur', () => setPaused(true));
// hidden page (another tab, the phone's home screen, the app in the background): the game pauses and the audio
// device is released; it is taken again when the page shows, silent until the player resumes
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
  const c = audio.context;
  if (c && typeof c.suspend === 'function') (document.hidden ? c.suspend() : c.resume()).catch(() => {});
});

function toggleMute() { audio.setMuted(!audio.muted); store.set('muted', audio.muted); $('mute').classList.toggle('off', audio.muted); $('mute').setAttribute('aria-pressed', String(audio.muted)); if (!audio.muted) audio.play('ui_click'); }
function syncShakeButton() { const b = $('opt-shake'); if (!b) return; b.textContent = `Screen shake: ${shakeOn() ? 'on' : 'off'}`; b.setAttribute('aria-pressed', String(shakeOn())); b.disabled = reducedMotion(); b.title = reducedMotion() ? 'Off: your system asks for reduced motion' : ''; }
$('opt-shake')?.addEventListener('click', () => { prefs.shake = !prefs.shake; store.set('shake', prefs.shake); audio.play('ui_click'); syncShakeButton(); });
$('mute').addEventListener('click', e => { audio.unlock(); toggleMute(); if (e.detail > 0 && screen === 'game') canvas.focus({ preventScroll: true }); });
$('start').addEventListener('click', e => startGame(e.detail === 0));
$('how-play').addEventListener('click', e => startGame(e.detail === 0));
$('how-open').addEventListener('click', () => { audio.unlock(); audio.play('ui_click'); fillHowList(); setScreen('how'); });
$('how-back').addEventListener('click', () => { audio.play('ui_click'); setScreen('title'); });
$('resume').addEventListener('click', () => setPaused(false));
// Restart and Main menu throw away a run that is never saved: arm on the first tap, act on the second within 3 s
let pauseArm = null;
function clearPauseArm() {
  if (pauseArm) { clearTimeout(pauseArm.timer); pauseArm = null; }
  $('pause-restart').textContent = 'Restart'; $('pause-menu').textContent = 'Main menu';
}
function confirmPauseClick(id, armedLabel, run) {
  return e => {
    if (!pauseArm || pauseArm.id !== id) {
      clearPauseArm();
      pauseArm = { id, timer: setTimeout(clearPauseArm, 3000) };
      $(id).textContent = armedLabel;
      return;
    }
    clearPauseArm();
    run(e);
  };
}
$('pause-restart').addEventListener('click', confirmPauseClick('pause-restart', 'Tap again to restart', e => startGame(e.detail === 0)));
$('pause-menu').addEventListener('click', confirmPauseClick('pause-menu', 'Tap again to quit', () => toTitle()));
$('again').addEventListener('click', e => startGame(e.detail === 0));
$('result-menu').addEventListener('click', toTitle);

// ---------- first-run coach steps ----------
// Each step shows only while it makes sense (and is skipped for good once the player has done it anyway).
function coachStep() {
  // tips belong to the calm opening; from the husk wave the top of the screen is the chain counter's
  if (coach.done.size >= COACH_STEPS.length || screen !== 'game' || paused || state.result || view.wave >= huskWave()) return null;
  const s = S(), v = view, L0 = UI.LAYOUT, n = id => COACH_STEPS.indexOf(id) + 1;
  if (!coach.done.has('build')) {
    let best = -1, bd = Infinity;
    s.plots.forEach((p, i) => { const d = Math.hypot(p.x - s.entry.x, p.y - s.entry.y); if (!v.towers[i] && d < bd) { bd = d; best = i; } });
    return best < 0 ? null : { id: 'build', n: n('build'), text: touchUI ? 'Tap a plot beside the road to build a tower.' : 'Click a plot beside the road to build a tower.', keys: touchUI ? 'Then tap a tower in the ring twice' : 'Keyboard: Tab, then Enter', plot: best, x: s.plots[best].x, y: s.plots[best].y - 30, ring: { x: s.plots[best].x, y: s.plots[best].y, r: s.plotRadius + 8 } };
  }
  if (!coach.done.has('wave') && v.wave === 0 && v.countdown != null) {
    return { id: 'wave', n: n('wave'), text: 'Ready? Start wave 1 early for bonus coins.', keys: touchUI ? null : 'Key: N', x: L0.next.x + L0.next.w / 2, y: L0.next.y - 8 };
  }
  if (!coach.done.has('upgrade')) {
    const i = v.towers.findIndex(t => t && t.level < 3 && v.coins >= UI.towerCost(s, t.kind, t.level + 1));
    if (i >= 0) return { id: 'upgrade', n: n('upgrade'), text: touchUI ? 'You can afford an upgrade. Tap your tower.' : 'You can afford an upgrade. Click your tower.', keys: touchUI ? 'Then tap the arrow twice' : 'Keyboard: Enter on its plot', plot: i, x: s.plots[i].x, y: s.plots[i].y - 62, ring: { x: s.plots[i].x, y: s.plots[i].y, r: s.plotRadius + 8 } };
  }
  // four pests bring the tip up; once up it stays while any pest is left, so it does not blink as they die
  if (!coach.done.has('cast') && v.wave >= 2 && v.abilities.downpour.readyTick <= v.tick && state.enemies.length >= (coach.cur?.id === 'cast' ? 1 : 4)) {
    const a = L0.abilities[0];
    return { id: 'cast', n: n('cast'), text: touchUI ? 'Pests bunching up? Tap Downpour, then the road.' : 'Pests bunching up? Press 1, then click the road.', keys: 'Downpour slows and soaks them', x: a.x, y: a.y - a.r - 6 };
  }
  return null;
}

// ---------- frame loop ----------
// While a pest's first-ever introduction card is up, 2x speed holds at 1x so the card can be read.
function tempo() { const c = ui.intros[0]; return speed === 2 && c?.first && c.t0 != null && c.closing == null ? 1 : speed; }
function gradeTarget() {
  if (!view) return [255, 255, 255];
  return view.wave >= view.waveCount ? [232, 184, 204] : view.wave >= huskWave() ? [198, 194, 238] : [255, 250, 236];
}
function step() {
  now += 1 / 60;
  const frozen = now < ui.freezeUntil;
  if (screen === 'game' && !paused) {
    if (!frozen) {
      const sp = tempo();
      worldT += sp / 60; fx.update(sp / 60);
      if (!state.result) { sub += sp; while (sub >= STEPS_PER_TICK) { sub -= STEPS_PER_TICK; logicTick(); } }
    }
    if (ui.resultAt != null && now >= ui.resultAt) showResult();
  } else if (screen === 'result') { worldT += 1 / 60; fx.update(1 / 60); }
  else if (screen === 'title' || screen === 'how') { // the title runs a quiet demo of the reference defence
    worldT += 1 / 60; fx.update(1 / 60);
    if (++sub >= STEPS_PER_TICK) { sub = 0; logicTick(); }
    if (state.result || ctx.tick > 3300) attract();
  }
  ui.shake = Math.max(0, ui.shake - 1.6 / 60);
  // colour grade eases toward the wave's mood over about two seconds
  const gt = gradeTarget(); for (let i = 0; i < 3; i++) ui.grade[i] += (gt[i] - ui.grade[i]) * 0.03;
  if (view) {
    // smooth purse counter
    const d = view.coins - ui.shownCoins; ui.shownCoins = Math.abs(d) < 1 ? view.coins : Math.round(ui.shownCoins + d * 0.25);
    for (const a of ['downpour', 'hands']) { const ready = view.abilities[a].readyTick <= view.tick; if (ready && ui.wasReady[a] === false) ui.readyFlash[a] = now; ui.wasReady[a] = ready; }
    if (ui.menu) ui.menu = UI.menuItems(view, ui.menuPlot); // live affordability
    if (ui.menu && !view.towers[ui.menuPlot] && ui.menu.items[0]?.type !== 'build') closeMenu(true);
    if (screen === 'game') {
      const c = coachStep();
      if (c?.id !== coach.cur?.id) { if (c) { coach.t0 = now; announce(`Tip: ${c.text}`); } }
      coach.cur = c;
    }
  }
}
function frame(t) {
  const raw = t - lastFrame, dt = Math.min(250, raw); lastFrame = t; acc += dt;
  if (raw > 0 && raw < 1000) { perf.frames[perf.fi] = raw; perf.fi = (perf.fi + 1) % perf.frames.length; perf.fn = Math.min(perf.fn + 1, perf.frames.length); if (raw > 33.4) perf.long++; }
  while (acc >= STEP) { acc -= STEP; step(); }
  fpsN++; if (t - fpsT >= 1000) { fps = Math.round(fpsN * 1000 / (t - fpsT)); fpsN = 0; fpsT = t; }
  try { render(); } catch (e) { console.error(e); }
  requestAnimationFrame(frame);
}
function framePercentiles() {
  const a = Array.from(perf.frames.subarray(0, perf.fn)).sort((x, y) => x - y), q = p => a.length ? +a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(2) : 0;
  return { p50: q(0.5), p95: q(0.95), p99: q(0.99), long: perf.long, samples: a.length };
}

// ---------- render ----------
const lerp = (a, b, k) => a + (b - a) * k;
function alpha() {
  if (screen === 'title' || screen === 'how') return Math.min(1, (sub + acc / STEP) / STEPS_PER_TICK);
  if (now < ui.freezeUntil) return Math.min(1, sub / STEPS_PER_TICK);
  return screen === 'game' && !paused && !state.result ? Math.min(1, (sub + acc / STEP * tempo()) / STEPS_PER_TICK) : 1;
}
function pos(key, x, y, k) { const p = prevPos.get(key); return p ? [lerp(p[0], x, k), lerp(p[1], y, k)] : [x, y]; }
const ANIM_DUR = { build: 0.45, upgrade: 0.35, specialize: 0.5, sell: 0.4 };
function buildScene(k) {
  const s = S(), tF = view.tick - 1 + k, squash = !reducedMotion();
  const enemyPos = new Map();
  // spawnK eases 0 -> 1 over the first 120 ms of a pest's life (style.md: squash on spawn)
  const enemies = state.enemies.map(e => { const [x, y] = pos(e.id, e.x, e.y, k); enemyPos.set(e.id, [x, y]);
    return { e, x, y, flash: Math.max(0, 1 - (now - (hitAt.get(e.id) ?? -9)) / 0.15), spawnK: squash && e.spawnTick >= 0 ? Math.max(0, Math.min(1, (tF - e.spawnTick) / 1.2)) : 1 }; });
  const guards = state.guards.filter(gd => gd.alive).map(gd => { const [x, y] = pos('g' + gd.id, gd.x, gd.y, k); return { gd, x, y, flash: 0 }; });
  const projectiles = state.projectiles.map(p => {
    const span = Math.max(1, p.hitTick - p.fireTick), q = Math.max(0, Math.min(1, (tF - p.fireTick) / span));
    const tp = p.targetId != null && enemyPos.get(p.targetId); const tx = tp ? tp[0] : p.toX, ty = tp ? tp[1] : p.toY;
    return { p, x: lerp(p.fromX, tx, q), y: lerp(p.fromY, ty, q), k: q };
  });
  const towers = [];
  for (let i = 0; i < s.plots.length; i++) {
    const t = state.towers[i], pl = s.plots[i];
    if (t) {
      towerRef[i] = t;
      const a = towerAnim.get(i), age = a ? now - a.t0 : 9;
      towers.push({ t, x: pl.x, y: pl.y, anim: a && age < ANIM_DUR[a.type] ? { type: a.type, k: age / ANIM_DUR[a.type] } : null, fireK: Math.min(1, (now - (fireAt.get(i) ?? -9)) / 0.25) });
    } else {
      const gh = ghosts.get(i);
      if (gh && now - gh.t0 < ANIM_DUR.sell) towers.push({ t: gh.t, x: pl.x, y: pl.y, anim: { type: 'sell', k: (now - gh.t0) / ANIM_DUR.sell }, fireK: 1 });
      else { ghosts.delete(i); towerRef[i] = null; }
    }
  }
  const plots = s.plots.map((p, i) => ({ i, x: p.x, y: p.y, hover: ui.hoverPlot === i, selected: ui.menuPlot === i || ui.drag?.plot === i, occupied: !!state.towers[i], focus: ui.kbd && ui.focus === i && screen === 'game' }));
  const flags = [];
  for (const t of state.towers) if (t && t.kind === 'scarecrow' && t.rally) {
    const dragging = ui.drag?.plot === t.plot;
    if (!dragging) flags.push({ plot: t.plot, x: t.rally.x, y: t.rally.y, active: ui.menuPlot === t.plot || ui.hoverPlot === t.plot });
  }
  return { plots, towers, enemies, guards, projectiles, zones: state.zones, flags };
}
function render() {
  if (!g) return;
  const k0 = canvas.width / W;
  g.setTransform(k0, 0, 0, canvas.height / H, 0, 0);
  if (!view) { g.fillStyle = '#8fbf5a'; g.fillRect(0, 0, W, H); return; }
  const s = S();
  g.drawImage(background(s), 0, 0, W, H);
  const k = alpha(), scene = buildScene(k);
  const shake = ui.shake > 0.01 && screen === 'game' && shakeOn() ? ui.shake * ui.shake * 7 : 0;
  const sx = shake ? (Math.random() * 2 - 1) * shake : 0, sy = shake ? (Math.random() * 2 - 1) * shake : 0;
  let t0 = performance.now();
  g.save(); g.translate(sx, sy);
  // range ring for hovered/selected tower or menu preview sits under sprites
  drawRanges(s);
  fx.draw(g, 'ground');
  let t1 = performance.now(); R.drawWorld(g, view, scene, worldT); const tw = performance.now() - t1;
  fx.draw(g, 'top');
  g.restore();
  // grade: a multiply wash that keeps the HUD untouched; warm day through wave 9, cool dusk from the husk
  // wave, rose for the boss. Emissive light (lanterns, magic shots) is added after it, so it glows against dusk.
  const gr = ui.grade;
  if (gr[0] + gr[1] + gr[2] < 763) { g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${gr[0] | 0},${gr[1] | 0},${gr[2] | 0})`; g.fillRect(0, 0, W, H); g.restore(); }
  g.save(); g.translate(sx, sy); R.drawLights(g, view, scene, worldT, Math.max(0.55, Math.min(1, 0.55 + (250 - gr[1]) / 42 * 0.45))); g.restore();
  ema('world', tw); ema('fx', performance.now() - t0 - tw);
  if (screen !== 'game' && screen !== 'result') return;
  t0 = performance.now(); drawInterface(s); ema('ui', performance.now() - t0);
  if (params.has('perf')) drawPerf();
}
function drawPerf() {
  const f = framePercentiles(), row = `logic ${perf.logic.toFixed(2)}  world ${perf.world.toFixed(2)}  fx+light ${perf.fx.toFixed(2)}  ui ${perf.ui.toFixed(2)} ms`;
  UI.text(g, row, 954, 44, { size: 11, align: 'right', color: '#f6e7c1', stroke: '#2b1d14', lw: 3 });
  UI.text(g, `frame p50 ${f.p50}  p95 ${f.p95}  p99 ${f.p99}  long ${f.long}  fps ${fps}`, 954, 58, { size: 11, align: 'right', color: '#f6e7c1', stroke: '#2b1d14', lw: 3 });
}
function drawRanges(s) {
  if (screen !== 'game') return;
  if (ui.menu && ui.menuPlot >= 0) {
    const p = s.plots[ui.menuPlot], t = view.towers[ui.menuPlot], it = ui.menu.items.find(i => i.id === ui.hoverItem);
    if (it?.preview) UI.drawRange(g, p.x, p.y, UI.towerRange(s, it.preview.kind, it.preview.level, it.preview.spec), it.ok ? '#f6e7c1' : '#d0453a');
    else if (t) UI.drawRange(g, p.x, p.y, UI.towerRange(s, t.kind, t.level, t.spec));
  } else if (ui.mode === 'idle' && ui.hoverPlot >= 0 && view.towers[ui.hoverPlot]) {
    const t = view.towers[ui.hoverPlot], p = s.plots[ui.hoverPlot];
    UI.drawRange(g, p.x, p.y, UI.towerRange(s, t.kind, t.level, t.spec), '#f6e7c1', 0.7);
  }
}
function drawInterface(s) {
  const m = ui.mouse;
  UI.drawPreview(g, R, view, now);
  const previewRight = view.preview && view.phase === 'playing' ? UI.LAYOUT.preview.x + 74 + view.preview.groups.length * 50 + 8 : 0;
  // the pointer at a plot is put away while that plot's own ring is open over it
  if (coach.cur || now - coach.okAt < 0.7) coach.box = UI.drawCoach(g, coach.cur, now, coach.t0, coach.okAt, reducedMotion(), previewRight, !(ui.menu && coach.cur?.plot === ui.menuPlot));
  else coach.box = null;
  // closing menu eases out
  if (ui.closing) {
    const k = 1 - (now - ui.closing.t0) / 0.12;
    if (k <= 0 || !view.towers || ui.closing.plot < 0) ui.closing = null;
    else UI.drawMenu(g, R, view, ui.closing.plot, ui.closing.menu, null, UI.easeInQuad(k), now);
  }
  if (ui.menu) {
    const k = Math.min(1, (now - ui.menuT) / 0.16);
    UI.drawMenu(g, R, view, ui.menuPlot, ui.menu, ui.hoverItem, UI.easeOutBack(k), now);
    const it = ui.menu.items.find(i => i.id === ui.hoverItem);
    if (it || view.towers[ui.menuPlot]) UI.drawStats(g, view, ui.menuPlot, it, ui.menu.center, touchUI && !ui.kbd, coach.box);
  } else if (ui.mode === 'idle' && ui.hoverPlot >= 0) {
    const p = s.plots[ui.hoverPlot];
    if (view.towers[ui.hoverPlot]) UI.drawTowerTag(g, view, ui.hoverPlot);
    else UI.text(g, 'Build', p.x, p.y + 1, { size: 12, align: 'center', color: '#f6e7c1', stroke: '#2b1d14', lw: 4 });
    if (ui.kbd && ui.focus === ui.hoverPlot) UI.keyBadge(g, 'Enter', p.x, p.y - s.plotRadius - 14);
  }
  if (ui.kbd && ui.menu) UI.keyBadge(g, 'Arrows pick  ·  Enter buys  ·  Esc closes', ui.menu.center.x, Math.min(H - 14, ui.menu.center.y + UI.LAYOUT.menuR + UI.LAYOUT.itemR + 30));
  if (ui.kbd && (ui.mode === 'target' || ui.mode === 'rallyPick')) UI.keyBadge(g, `Arrows move  ·  Enter ${ui.mode === 'target' ? 'casts' : 'places'}  ·  Esc cancels`, m.x, Math.min(H - 14, m.y + (ui.mode === 'target' && ui.targeting === 'downpour' ? 92 : 44)));
  if (ui.mode === 'target' && m.inside) {
    const a = ui.targeting, info = s.abilities[a], ok = canDo({ type: 'cast', ability: a, x: Math.round(m.x), y: Math.round(m.y) });
    UI.drawTarget(g, m.x, m.y, a === 'downpour' ? info.radius : 30, ok, info.name);
  }
  if (ui.mode === 'rallyPick' && m.inside) UI.drawRallyDrag(g, s, ui.rallyPlot, m.x, m.y, canDo({ type: 'rally', plot: ui.rallyPlot, x: Math.round(m.x), y: Math.round(m.y) }));
  if (ui.drag) UI.drawRallyDrag(g, s, ui.drag.plot, ui.drag.x, ui.drag.y, canDo({ type: 'rally', plot: ui.drag.plot, x: Math.round(ui.drag.x), y: Math.round(ui.drag.y) }));
  // the selected or hovered scarecrow's flag is lifted above its guards so it can always be grabbed
  if (!ui.drag && ui.mode !== 'target') for (const t of state.towers) if (t && t.kind === 'scarecrow' && t.rally && (t.plot === ui.menuPlot || t.plot === ui.hoverPlot || flagAt(m.x, m.y) === t.plot)) UI.drawFlagHandle(g, t.rally.x, t.rally.y, now);
  ui.banners = ui.banners.filter(b => UI.drawBanner(g, b, now));
  UI.drawHud(g, R, { view, hover: ui.hoverHud, now, speed, paused, targeting: ui.targeting, chain: ui.chain, chainAt: ui.chainAt,
    lifeHitAt: ui.lifeHitAt, coinBumpAt: ui.coinBumpAt, shownCoins: ui.shownCoins, readyFlash: ui.readyFlash, incomeScale: L.config.coinIncomeScale, reduced: reducedMotion(), held: tempo() !== speed, keys: !touchUI });
  const card = ui.intros[0];
  if (card) {
    if (card.t0 == null) { card.t0 = now; audio.play('intro'); const C = COPY.enemies[card.kind]; if (C) announce(`New pest: ${C.name}. ${C.card} ${C.tip}`); }
    const b0 = card.box, m = ui.mouse;
    const over = !!b0 && m.inside && !ui.kbd && m.x >= b0.x && m.x <= b0.x + b0.w && m.y >= b0.y && m.y <= b0.y + b0.h;
    card.held = tempo() !== speed;
    const box = UI.drawIntro(g, R, card, now, over || !!ui.menu || ui.mode !== 'idle'); card.box = box;
    if (box.done) ui.intros.shift();
  }
  // after the intro card, which fades but would otherwise cover it
  if (touchCancelShown()) { const a = ui.mode === 'target' ? COPY.abilities[ui.targeting] : null; UI.drawTouchCancel(g, ui.mode, a?.name, a?.blurb); }
}
// the intro card's and the coach strip's close buttons take clicks (checked before world clicks); the rest of
// both panels is click-through
canvas.addEventListener('pointerdown', e => {
  const p = toStage(e), c = ui.intros[0], cb = coach.box?.close;
  if (cb && Math.hypot(p.x - cb.x, p.y - cb.y) <= cb.r) { coachSkip(); e.stopImmediatePropagation(); return; }
  if (!c?.box || c.closing != null) return;
  const b = c.box.close;
  if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r) { c.closing = now; audio.play('ui_click'); e.stopImmediatePropagation(); }
}, { capture: true });

// ---------- How to Play content ----------
function fillHowList() {
  const list = $('how-list'); list.innerHTML = '';
  for (const line of touchUI ? COPY.howToTouch : COPY.howTo) { const li = document.createElement('li'); li.textContent = line; list.append(li); }
}
function fillHow() {
  fillHowList();
  const row = $('how-towers'); row.innerHTML = '';
  for (const kind of ['scarecrow', 'pea', 'lantern', 'mortar']) {
    const d = document.createElement('div'), c = document.createElement('canvas'); c.width = c.height = 88;
    const cg = c.getContext('2d'); cg.scale(2, 2); try { R.drawIcon(cg, kind, 22, 24, 38); } catch {}
    const b = document.createElement('b'); b.textContent = COPY.towers[kind].name;
    const r = document.createElement('span'); r.textContent = COPY.towers[kind].role;
    d.append(c, b, r); row.append(d);
  }
}

// ---------- test hook ----------
function distToRoad(x, y, road) {
  let m = Infinity;
  for (let i = 1; i < road.length; i++) {
    const [ax, ay] = road[i - 1], [bx, by] = road[i], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return m;
}
window.__omGame = {
  getState() {
    const phase = screen === 'loading' ? 'loading' : screen === 'game' || screen === 'result' ? state.phase : 'title';
    const { static: _s, ...rest } = view;
    return JSON.parse(JSON.stringify({ ...rest, phase, screen, running: screen === 'game' && !paused && !state.result, paused, speed,
      ui: { mode: ui.mode, menuPlot: ui.menuPlot, hoverPlot: ui.hoverPlot, hoverItem: ui.hoverItem, targeting: ui.targeting,
        keyboard: ui.kbd, focusPlot: ui.focus, cursor: ui.kbd ? { x: ui.mouse.x, y: ui.mouse.y } : null, coach: coach.cur?.id ?? null, intro: ui.intros[0]?.kind ?? null, held: tempo() !== speed,
        hitstop: now < ui.freezeUntil, reducedMotion: reducedMotion(), shake: shakeOn(), coachClose: coach.box?.close ?? null } }));
  },
  getStats: () => ({ fps, tick: view?.tick ?? 0, entities: state ? state.enemies.length + state.guards.length + state.projectiles.length : 0, drawCalls: 1, triangles: 0, speed,
    ms: { logic: +perf.logic.toFixed(3), world: +perf.world.toFixed(3), fxAndLight: +perf.fx.toFixed(3), ui: +perf.ui.toFixed(3) }, frame: framePercentiles() }),
  start() { if (screen !== 'game') startGame(); },
  sendAction(a) {
    if (!a || typeof a !== 'object') return false;
    if (a.type === 'start') { if (screen !== 'game') startGame(); return true; }
    if (screen !== 'game') startGame();
    if (a.type === 'speed') { speed = a.value === 1 ? 1 : a.value === 2 ? 2 : speed === 2 ? 1 : 2; return speed; }
    if (a.type === 'pause') { setPaused(a.value ?? !paused); return paused; }
    // Test/cover hook: fast-forward by replaying the logic's own reference build order (no rule shortcuts).
    if (a.type === 'replay') { if (a.fresh) newGame(); return replay(a.toTick | 0); }
    return send(a);
  },
  runSelfTests() {
    const out = {};
    try { Object.assign(out, L.selfTest()); } catch (e) { out.logicSelfTest = { pass: false, detail: String(e) }; }
    const s = view.static, bad = state.enemies.filter(e => distToRoad(e.x, e.y, s.road) > s.roadHalfWidth + 0.5);
    out.liveRoadBound = { pass: bad.length === 0, detail: `${state.enemies.length} live pests, ${bad.length} off-road` };
    out.liveCoinsNonNegative = { pass: state.coins >= 0, detail: `coins ${state.coins}` };
    out.liveScreenCap = { pass: state.enemies.length <= view.cap, detail: `${state.enemies.length} alive / cap ${view.cap}` };
    // the stage box is 16:9, inside the window, and the canvas backing store matches it at the current dpr
    if (resizeQueued) resize();
    const r = stage.getBoundingClientRect(), fit = r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
    const crisp = Math.abs(canvas.width - Math.round(r.width * dpr)) <= 1 && Math.abs(canvas.height - Math.round(r.height * dpr)) <= 1;
    out.stageFixed = { pass: Math.abs(r.width / r.height - W / H) < 0.01 && fit && crisp, detail: `stage ${r.width.toFixed(1)}x${r.height.toFixed(1)} css, canvas ${canvas.width}x${canvas.height} @${dpr}` };
    return out;
  },
};

// ---------- boot: short preloader, then title ----------
(async function boot() {
  audio.setMuted(!!store.get('muted', false)); $('mute').classList.toggle('off', audio.muted); $('mute').setAttribute('aria-pressed', String(audio.muted));
  $('title-tag').textContent = COPY.tagline; $('loader-tip').textContent = COPY.tips[(Math.random() * COPY.tips.length) | 0];
  // the site's Android download page (app/): not inside the Android app itself, nor in the OpenGame workspace
  // (its play URLs live under /api/games/, and its preview embeds the game in a frame)
  $('app-link').hidden = !(/^https?:$/.test(location.protocol) && location.hostname !== 'appassets.androidplatform.net' &&
    !location.pathname.includes('/api/games/') && window.top === window);
  setScreen('loading');
  if (!g) { // graceful stop: no 2D canvas (blocked or out of memory) -> say so instead of throwing every frame
    $('loader-tip').textContent = 'This browser could not open a drawing canvas, so the game cannot start. Try another browser or turn off strict canvas blocking.';
    $('loader').classList.add('failed'); return;
  }
  reducedMQ?.addEventListener?.('change', syncShakeButton);
  newGame();
  requestAnimationFrame(frame);
  const fill = $('loader-fill'), steps = [() => background(S()), fillHow, () => {}, () => {}];
  for (let i = 0; i < steps.length; i++) { try { steps[i](); } catch (e) { console.error(e); } fill.style.width = ((i + 1) / steps.length * 100) + '%'; await new Promise(r => setTimeout(r, 90)); }
  if (params.has('autostart')) startGame(); else toTitle();
})();
