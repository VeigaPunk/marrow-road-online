// Marrow Road — in-game interface drawn on the stage canvas: HUD, radial build/upgrade menu,
// range rings, hover stats, next-wave preview + entry marker, ability buttons and targeting,
// rally-flag dragging, introduction cards, banners. Pure drawing + layout; client.js owns state.
import { COPY } from './content.js';

export const INK = '#2b1d14', PARCH = '#f6e7c1', PARCH2 = '#e2c98f', WOOD = '#8a5a33',
  GOOD = '#5fae3e', BAD = '#d0453a', GOLD = '#f2c230', RAIN = '#5aa9e6', GREY = '#cbb98d',
  // darker red/green for small text on parchment and price pills (GOOD/BAD stay for fills, icons and rings)
  TEXT_BAD = '#a32b22', TEXT_GOOD = '#2b5c1a';

// ---------- layout (logical stage pixels) ----------
export const LAYOUT = {
  bar: { x: 6, y: 4, w: 330, h: 28 },
  purse: { x: 118, y: 18 },
  lives: { x: 30, y: 18 },
  speed: { x: 846, y: 4, w: 50, h: 28 },
  pause: { x: 902, y: 4, w: 50, h: 28 },
  next: { x: 770, y: 494, w: 140, h: 38 },
  abilities: [{ id: 'downpour', x: 38, y: 503, r: 26, key: '1' }, { id: 'hands', x: 102, y: 503, r: 26, key: '2' }],
  cancel: { x: 142, y: 488, w: 92, h: 30 },
  preview: { x: 6, y: 40 },
  menuR: 56, itemR: 20,
};

export const easeOutBack = k => { const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
export const easeInQuad = k => k * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- primitives ----------
export function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
export function panel(g, x, y, w, h, r = 10, fill = PARCH, lw = 3) {
  g.fillStyle = INK; rr(g, x, y + 3, w, h, r); g.fill();
  g.fillStyle = fill; rr(g, x, y, w, h, r); g.fill();
  g.lineWidth = lw; g.strokeStyle = INK; g.stroke();
}
export function text(g, s, x, y, { size = 14, color = INK, stroke = null, align = 'left', weight = 800, base = 'middle', lw = 4 } = {}) {
  g.font = `${weight} ${size}px "Trebuchet MS", Verdana, system-ui, sans-serif`;
  g.textAlign = align; g.textBaseline = base;
  if (stroke) { g.lineJoin = 'round'; g.lineWidth = lw; g.strokeStyle = stroke; g.strokeText(s, x, y); }
  g.fillStyle = color; g.fillText(s, x, y);
}
function wrap(g, s, maxW, size, weight = 600) {
  g.font = `${weight} ${size}px "Trebuchet MS", Verdana, system-ui, sans-serif`;
  const words = String(s).split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
function ring(g, x, y, r, color, dash = [8, 6], alpha = 1, fill = null) {
  g.save(); g.globalAlpha = alpha;
  if (fill) { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  g.setLineDash(dash); g.lineWidth = 3; g.strokeStyle = INK; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 2; g.strokeStyle = color; g.stroke(); g.restore();
}
function coinGlyph(g, x, y, r = 7) {
  g.fillStyle = GOLD; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#fff6c8'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, Math.PI * 2); g.fill();
}
function costPill(g, x, y, value, ok, prefix = '') {
  const s = prefix + value; g.font = '800 12px "Trebuchet MS", Verdana, sans-serif';
  const w = g.measureText(s).width + 24;
  panel(g, x - w / 2, y - 9, w, 18, 9, ok ? PARCH : '#f0d3c9', 2);
  coinGlyph(g, x - w / 2 + 10, y, 5);
  text(g, s, x - w / 2 + 18, y + 1, { size: 12, color: ok ? INK : TEXT_BAD });
}
function flagGlyph(g, x, y, s = 1, color = BAD) {
  g.save(); g.translate(x, y); g.scale(s, s); g.lineCap = 'round';
  g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(-4, 10); g.lineTo(-4, -12); g.stroke();
  g.fillStyle = color; g.beginPath(); g.moveTo(-3, -12); g.lineTo(11, -7); g.lineTo(-3, -1); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke();
  g.restore();
}
function arrowGlyph(g, x, y, color = GOOD) {
  g.save(); g.translate(x, y); g.fillStyle = color; g.strokeStyle = INK; g.lineWidth = 2.5; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(0, -11); g.lineTo(10, 0); g.lineTo(4, 0); g.lineTo(4, 10); g.lineTo(-4, 10); g.lineTo(-4, 0); g.lineTo(-10, 0); g.closePath();
  g.fill(); g.stroke(); g.restore();
}

// ---------- stats helpers ----------
export const towerCost = (S, kind, level) => S.towers[kind].levels[level - 1].cost;
export function towerStats(S, kind, level, spec) {
  const T = S.towers[kind], L = spec ? { ...T.levels[2], ...T.specs[spec] } : T.levels[level - 1];
  return L;
}
export function statLines(S, kind, level, spec) {
  const T = S.towers[kind], s = towerStats(S, kind, level, spec), out = [];
  if (kind === 'scarecrow') {
    out.push(['Guards', String(s.guards ?? T.levels[2].guards ?? 3)]);
    if (s.guardHp != null) out.push(['Guard health', String(s.guardHp)]);
    if (s.guardDamage != null) out.push(['Guard hit', String(s.guardDamage)]);
    if (spec === 'crowkeeper' && s.damage) out.push(['Crow peck', `${s.damage} · air`]);
    out.push(['Flag reach', String(S.rallyRange)]);
  } else {
    const type = T.dmgType === 'magic' ? 'magic' : T.dmgType === 'splash' ? 'splash' : 'physical';
    out.push(['Damage', `${s.damage} ${type}`]);
    if (s.cooldownTicks) out.push(['Rate', `${(10 / s.cooldownTicks).toFixed(1)}/s`]);
    out.push(['Range', String(s.range)]);
    if (s.splash) out.push(['Blast', String(s.splash)]);
    out.push(['Hits flyers', T.targetsAir ? 'yes' : 'no']);
  }
  return out;
}
export const towerRange = (S, kind, level, spec) => kind === 'scarecrow' ? S.rallyRange : towerStats(S, kind, level, spec).range;

// ---------- radial menu ----------
const BUILD_ORDER = [['scarecrow', -90], ['pea', 0], ['lantern', 90], ['mortar', 180]];
export function menuCenter(S, plot) {
  const p = S.plots[plot], R = LAYOUT.menuR, pad = LAYOUT.itemR + 12;
  return { x: clamp(p.x, R + pad, 960 - R - pad), y: clamp(p.y, 36 + R + pad, 540 - R - pad - 8) };
}
/** Items for the menu on `plot`, each with position, cost and the action it sends. */
export function menuItems(view, plot) {
  const S = view.static, c = menuCenter(S, plot), R = LAYOUT.menuR, t = view.towers[plot], items = [];
  const at = (deg) => ({ x: c.x + Math.cos(deg * Math.PI / 180) * R, y: c.y + Math.sin(deg * Math.PI / 180) * R });
  if (!t) {
    for (const [kind, deg] of BUILD_ORDER) {
      const cost = towerCost(S, kind, 1);
      items.push({ id: 'build:' + kind, type: 'build', icon: kind, kind, cost, ok: view.coins >= cost, ...at(deg),
        action: { type: 'build', plot, tower: kind }, preview: { kind, level: 1, spec: null } });
    }
  } else {
    const T = S.towers[t.kind];
    if (t.level < 3) {
      const cost = towerCost(S, t.kind, t.level + 1);
      items.push({ id: 'upgrade', type: 'upgrade', icon: t.kind, kind: t.kind, cost, ok: view.coins >= cost, ...at(-90),
        action: { type: 'upgrade', plot, level: t.level + 1 }, preview: { kind: t.kind, level: t.level + 1, spec: null } });
    } else if (t.level === 3) {
      Object.keys(T.specs).forEach((spec, i) => {
        const cost = T.specs[spec].cost;
        items.push({ id: 'spec:' + spec, type: 'spec', icon: spec, kind: t.kind, spec, cost, ok: view.coins >= cost, ...at(i ? -50 : -130),
          action: { type: 'specialize', plot, spec }, preview: { kind: t.kind, level: 4, spec } });
      });
    }
    const refund = Math.floor(t.spent * 0.6);
    items.push({ id: 'sell', type: 'sell', icon: 'coin', cost: refund, ok: true, ...at(90), action: { type: 'sell', plot } });
    if (t.kind === 'scarecrow') items.push({ id: 'rally', type: 'rally', icon: 'flag', ok: true, ...at(180), action: null });
  }
  return { center: c, items };
}
export function hitItem(menu, x, y) {
  // icon circles first: an upper item's wide price pill hangs near the next icon (spec pill over rally's top)
  for (const it of menu.items) if (Math.hypot(x - it.x, y - it.y) <= LAYOUT.itemR + 4) return it;
  for (const it of menu.items) if (it.cost != null && Math.abs(x - it.x) <= 26 && y >= it.y + 20 && y <= it.y + 42) return it;
  return null;
}

/** Draws the open radial menu. k = 0..1 open progress (already eased by caller). */
export function drawMenu(g, R, view, plot, menu, hoverId, k, now) {
  const S = view.static, p = S.plots[plot], c = menu.center;
  g.save();
  // tether from plot to a shifted centre
  if (Math.hypot(c.x - p.x, c.y - p.y) > 2) { g.globalAlpha = 0.8 * k; g.strokeStyle = INK; g.lineWidth = 3; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(c.x, c.y); g.stroke(); g.setLineDash([]); }
  g.globalAlpha = Math.min(1, k * 1.4);
  g.fillStyle = '#2b1d1426'; g.beginPath(); g.arc(c.x, c.y, LAYOUT.menuR * k, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f6e7c1aa'; g.lineWidth = 2; g.stroke();
  for (const it of menu.items) {
    const x = c.x + (it.x - c.x) * k, y = c.y + (it.y - c.y) * k, hov = it.id === hoverId;
    const r = LAYOUT.itemR * (hov ? 1.12 : 1) * (0.6 + 0.4 * k);
    g.fillStyle = INK; g.beginPath(); g.arc(x, y + 3, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = !it.ok ? GREY : hov ? '#fff4d6' : PARCH; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.lineWidth = 3; g.strokeStyle = hov && it.ok ? GOLD : INK; g.stroke();
    if (hov && it.ok) { g.lineWidth = 1.5; g.strokeStyle = INK; g.beginPath(); g.arc(x, y, r + 2.5, 0, Math.PI * 2); g.stroke(); }
    g.save(); if (!it.ok) g.globalAlpha *= 0.45;
    if (it.type === 'rally') flagGlyph(g, x + 1, y + 1, 0.9);
    else if (it.type === 'sell') { coinGlyph(g, x, y, 10); text(g, '$', x, y + 1, { size: 11, align: 'center', color: INK }); }
    else R.drawIcon(g, it.icon, x, y + (it.type === 'upgrade' ? 3 : 0), 26);
    if (it.type === 'upgrade') arrowGlyph(g, x + 12, y - 11, it.ok ? GOOD : GREY);
    g.restore();
    if (it.type === 'sell') costPill(g, x, y + r + 9, it.cost, true, '+');
    else if (it.cost != null) costPill(g, x, y + r + 9, it.cost, it.ok);
  }
  const t = view.towers[plot];
  if (t && t.level === 4) text(g, 'MAX', c.x, c.y - LAYOUT.menuR, { size: 13, align: 'center', color: GOLD, stroke: INK });
  g.restore();
}

/** Stats card for a hovered menu item or a hovered tower. `touch`: the item was picked by a first tap, so the card
 *  says that a second tap buys it (touch has no hover to preview with). `avoid`: a box the card drops below
 *  rather than cover (the first-run tip strip). */
export function drawStats(g, view, plot, item, anchor, touch = false, avoid = null) {
  const S = view.static, t = view.towers[plot];
  let title, sub, lines, blurb, cost = null, ok = true;
  if (item && item.type === 'sell') {
    title = 'Sell'; sub = `Returns 60% of ${t.spent}`; lines = [['Refund', String(item.cost)]]; blurb = '';
  } else if (item && item.type === 'rally') {
    title = 'Move guards'; sub = touch ? 'Tap the road, or drag the flag' : 'Click the road, or drag the flag'; lines = [['Flag reach', String(S.rallyRange)]]; blurb = '';
  } else {
    const pv = item ? item.preview : { kind: t.kind, level: t.level, spec: t.spec };
    const kind = pv.kind, T = S.towers[kind], C = COPY.towers[kind] || { name: T.name, role: '', blurb: '' };
    if (pv.spec) { const SC = COPY.specs[pv.spec] || { name: T.specs[pv.spec].name, blurb: T.specs[pv.spec].blurb }; title = SC.name; sub = `${C.name} · level 4`; blurb = SC.blurb; }
    else { title = C.name; sub = `${C.role} · level ${pv.level}`; blurb = item && item.type === 'upgrade' ? '' : C.blurb; }
    lines = statLines(S, kind, pv.level, pv.spec);
    if (item && item.type === 'upgrade' && t) {
      const before = Object.fromEntries(statLines(S, t.kind, t.level, t.spec));
      lines = lines.map(([k, v]) => [k, before[k] && before[k] !== v ? `${before[k]} → ${v}` : v]);
    }
    if (item) { cost = item.cost; ok = item.ok; }
  }
  const w = 214, lineH = 17, bl = blurb ? wrap(g, blurb, w - 20, 12) : [];
  const sellNote = touch && item?.type === 'sell';
  const h = 46 + lines.length * lineH + (bl.length ? bl.length * 15 + 6 : 0) + (cost != null || sellNote ? 22 : 0);
  let x = anchor.x > 560 ? anchor.x - LAYOUT.menuR - 40 - w : anchor.x + LAYOUT.menuR + 40;
  x = clamp(x, 6, 954 - w); let y = clamp(anchor.y - h / 2, 40, 530 - h);
  if (avoid && x < avoid.x + avoid.w && x + w > avoid.x && y < avoid.y + avoid.h + 6) y = Math.min(530 - h, avoid.y + avoid.h + 6);
  panel(g, x, y, w, h, 10);
  text(g, title, x + 10, y + 15, { size: 15 });
  text(g, sub, x + 10, y + 33, { size: 11, color: WOOD, weight: 700 });
  let yy = y + 52;
  for (const [k, v] of lines) { text(g, k, x + 10, yy, { size: 12, color: '#6b4a30', weight: 700 }); text(g, v, x + w - 10, yy, { size: 12, align: 'right' }); yy += lineH; }
  if (bl.length) { yy += 2; for (const l of bl) { text(g, l, x + 10, yy, { size: 12, weight: 600, color: '#4a3424' }); yy += 15; } }
  if (cost != null) { yy += 4; costPill(g, x + 40, yy, cost, ok); if (!ok) text(g, 'Not enough coins', x + w - 10, yy, { size: 12, color: TEXT_BAD, align: 'right' }); else if (touch) text(g, 'Tap again to buy', x + w - 10, yy, { size: 12, color: TEXT_GOOD, align: 'right' }); }
  if (sellNote) text(g, 'Tap again to sell', x + 10, yy + 4, { size: 12, color: TEXT_GOOD });
}

export function drawRange(g, x, y, r, color = PARCH, alpha = 0.95) {
  ring(g, x, y, r, color, [8, 6], alpha, '#f6e7c122');
}

// ---------- HUD ----------
function button(g, b, label, { on = false, hot = false, disabled = false } = {}) {
  const press = hot && !disabled ? 1 : 0;
  g.fillStyle = INK; rr(g, b.x, b.y + 3, b.w, b.h, 8); g.fill();
  g.fillStyle = disabled ? GREY : on ? GOLD : hot ? '#f2d89e' : PARCH2; rr(g, b.x, b.y + press, b.w, b.h, 8); g.fill();
  g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  if (typeof label === 'function') label(b.x + b.w / 2, b.y + b.h / 2 + press);
  else text(g, label, b.x + b.w / 2, b.y + b.h / 2 + 1 + press, { size: 14, align: 'center', color: disabled ? '#8a7a5a' : INK });
}
export const inRect = (b, x, y, s = 0) => x >= b.x - s && x <= b.x + b.w + s && y >= b.y - s && y <= b.y + b.h + s;
/** A small parchment key cap with a label, centred on x (shortcut hints: HUD buttons, keyboard mode). */
export function keyBadge(g, label, x, y, size = 10) {
  g.font = `800 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  const w = Math.max(16, g.measureText(label).width + 10), h = size + 6;
  x = clamp(x, w / 2 + 4, 956 - w / 2);
  panel(g, x - w / 2, y - h / 2, w, h, 5, PARCH2, 2);
  text(g, label, x, y + 1, { size, align: 'center' });
}

export function drawHud(g, R, h) {
  const { view, hover, now } = h, L = LAYOUT, S = view.static;
  // left bar: lives, coins, wave
  panel(g, L.bar.x, L.bar.y, L.bar.w, L.bar.h, 9);
  const lifePulse = Math.max(0, 1 - (now - h.lifeHitAt) / 0.5), coinPulse = Math.max(0, 1 - (now - h.coinBumpAt) / 0.25);
  g.save(); g.translate(L.lives.x, L.lives.y); g.scale(1 + lifePulse * 0.35, 1 + lifePulse * 0.35); R.drawIcon(g, 'life', 0, 0, 20); g.restore();
  text(g, String(view.lives), 44, 19, { size: 17, color: lifePulse > 0.05 ? BAD : INK });
  g.save(); g.translate(L.purse.x, L.purse.y); g.scale(1 + coinPulse * 0.3, 1 + coinPulse * 0.3); R.drawIcon(g, 'coin', 0, 0, 20); g.restore();
  text(g, String(h.shownCoins), 132, 19, { size: 17 });
  text(g, `Wave ${Math.max(view.wave, 0)}/${view.waveCount}`, 232, 19, { size: 15, color: WOOD });
  // right: speed + pause
  button(g, L.speed, (cx, cy) => { g.save(); if (h.held) g.globalAlpha = 0.45; drawChevrons(g, cx - 10, cy, h.speed === 2 ? 2 : 1); text(g, h.speed === 2 ? '2x' : '1x', cx + 10, cy + 1, { size: 13, align: 'center' }); g.restore(); }, { on: h.speed === 2, hot: hover === 'speed' });
  button(g, L.pause, (cx, cy) => { g.fillStyle = INK; if (h.paused) { g.beginPath(); g.moveTo(cx - 5, cy - 7); g.lineTo(cx + 7, cy); g.lineTo(cx - 5, cy + 7); g.fill(); } else { g.fillRect(cx - 6, cy - 7, 4, 14); g.fillRect(cx + 2, cy - 7, 4, 14); } }, { on: h.paused, hot: hover === 'pause' });
  // shortcut key caps, matching the ability buttons' number badges (not on touch screens, which have no keys)
  if (h.keys) {
    keyBadge(g, 'F', L.speed.x + L.speed.w - 3, L.speed.y + L.speed.h + 3, 9);
    keyBadge(g, 'Space', L.pause.x + L.pause.w - 12, L.pause.y + L.pause.h + 3, 9);
  }
  // boss bar: the caterpillar's health with a notch per segment still attached
  const boss = view.enemies.find(e => e.kind === 'caterpillar');
  if (boss) {
    const bx = 380, bw = 200, frac = Math.max(0, boss.hp / boss.maxHp);
    panel(g, bx - 6, 5, bw + 12, 26, 8);
    g.fillStyle = '#3a2a1e'; rr(g, bx, 18, bw, 8, 4); g.fill();
    g.fillStyle = '#7cc243'; rr(g, bx, 18, Math.max(4, bw * frac), 8, 4); g.fill();
    g.strokeStyle = INK; g.lineWidth = 1.5;
    for (let i = 1; i < 10; i++) { const x = bx + bw * i / 10; g.beginPath(); g.moveTo(x, 18); g.lineTo(x, 26); g.stroke(); }
    text(g, `Great Caterpillar · ${boss.segments ?? 0} segments`, 480, 12, { size: 10, align: 'center', color: WOOD });
  }
  // chain counter (from the husk wave on)
  if (h.chain >= 2 && now - h.chainAt < 0.9) {
    const k = h.reduced ? 1 : Math.min(1, (now - h.chainAt) / 0.12), s = 1 + (1 - k) * 0.4;
    g.save(); g.translate(480, boss ? 48 : 20); g.scale(s, s);
    text(g, `CHAIN x${h.chain}`, 0, 0, { size: h.chain >= 10 ? 24 : 19, align: 'center', color: h.chain >= 10 ? BAD : GOLD, stroke: INK, lw: 5 });
    g.restore();
  }
  // abilities
  for (const a of L.abilities) {
    const info = S.abilities[a.id], st = view.abilities[a.id], left = Math.max(0, st.readyTick - view.tick), frac = left / info.cooldownTicks;
    const sel = h.targeting === a.id, hot = hover === a.id, ready = left <= 0;
    g.fillStyle = INK; g.beginPath(); g.arc(a.x, a.y + 3, a.r, 0, Math.PI * 2); g.fill();
    g.fillStyle = sel ? GOLD : ready ? (hot ? '#fff4d6' : PARCH) : GREY; g.beginPath(); g.arc(a.x, a.y, a.r, 0, Math.PI * 2); g.fill();
    g.save(); if (!ready) g.globalAlpha = 0.5; R.drawIcon(g, a.id, a.x, a.y, 32); g.restore();
    if (!ready) {
      g.fillStyle = '#2b1d1488'; g.beginPath(); g.moveTo(a.x, a.y); g.arc(a.x, a.y, a.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); g.closePath(); g.fill();
      text(g, String(Math.ceil(left / 10)), a.x, a.y + 1, { size: 16, align: 'center', color: PARCH, stroke: INK });
    } else if (now - (h.readyFlash[a.id] ?? -9) < 0.5) {
      const k = (now - h.readyFlash[a.id]) / 0.5; ring(g, a.x, a.y, a.r + 4 + k * 10, GOLD, [], 1 - k);
    }
    g.lineWidth = 3; g.strokeStyle = INK; g.beginPath(); g.arc(a.x, a.y, a.r, 0, Math.PI * 2); g.stroke();
    if (h.keys) { panel(g, a.x + a.r - 14, a.y - a.r - 4, 16, 16, 5, PARCH2, 2); text(g, a.key, a.x + a.r - 6, a.y - a.r + 5, { size: 11, align: 'center' }); }
    if (hot && !sel) {
      const C = COPY.abilities[a.id] || { name: info.name, blurb: '' }, lines = wrap(g, C.blurb, 190, 12), w = 210, hh = 34 + lines.length * 15;
      panel(g, 8, a.y - a.r - 14 - hh, w, hh, 9);
      text(g, C.name, 18, a.y - a.r - hh + 3, { size: 14 });
      lines.forEach((l, i) => text(g, l, 18, a.y - a.r - hh + 22 + i * 15, { size: 12, weight: 600, color: '#4a3424' }));
    }
  }
  // next wave / call early
  const canCall = view.countdown != null && view.wave < view.waveCount && view.phase === 'playing';
  if (canCall) {
    const bonus = Math.ceil(view.countdown / 10) * (h.incomeScale ?? 1), b = L.next, pulse = view.wave === 0 ? (Math.sin(now * 5) + 1) * 0.5 : 0;
    if (pulse) { g.save(); g.globalAlpha = 0.35 * pulse; g.fillStyle = GOLD; rr(g, b.x - 4, b.y - 4, b.w + 8, b.h + 8, 12); g.fill(); g.restore(); }
    button(g, b, (cx, cy) => {
      text(g, view.wave === 0 ? 'Start wave 1' : `Call wave ${view.wave + 1}`, b.x + 10, cy - 7, { size: 13 });
      coinGlyph(g, b.x + 16, cy + 9, 5); text(g, `+${Math.round(bonus)} early`, b.x + 25, cy + 10, { size: 12, color: TEXT_GOOD });
      text(g, `${Math.ceil(view.countdown / 10)}s`, b.x + b.w - 10, cy, { size: 16, align: 'right', color: WOOD });
    }, { hot: hover === 'next' });
    if (h.keys) keyBadge(g, 'N', b.x + b.w - 12, b.y - 1, 9);
  }
}
function drawChevrons(g, x, y, n) {
  g.fillStyle = INK; for (let i = 0; i < n; i++) { const ox = x - (n - 1) * 3 + i * 6; g.beginPath(); g.moveTo(ox - 3, y - 6); g.lineTo(ox + 3, y); g.lineTo(ox - 3, y + 6); g.lineTo(ox - 1, y); g.closePath(); g.fill(); }
}

/** HUD hit-test: returns 'speed'|'pause'|'next'|'downpour'|'hands'|'bar'|null. `slop` widens the buttons
 *  (logical px) so they stay hittable when the stage is drawn small. */
export function hudHit(view, x, y, slop = 0) {
  const L = LAYOUT;
  // speed and pause get a taller band on small stages; their shared gap is split at x=899 so neither steals the other's taps
  if (x >= L.speed.x - slop && x < 899 && y >= -slop && y <= 60 + slop) return 'speed';
  if (x >= 899 && x <= L.pause.x + L.pause.w + slop && y >= -slop && y <= 60 + slop) return 'pause';
  if (view.countdown != null && view.wave < view.waveCount && inRect(L.next, x, y, slop)) return 'next';
  for (const a of L.abilities) if (Math.hypot(x - a.x, y - a.y) <= a.r + 2 + slop) return a.id;
  if (inRect(L.bar, x, y)) return 'bar';
  return null;
}

// ---------- next-wave preview + entry marker ----------
export function drawPreview(g, R, view, now) {
  const S = view.static;
  if (view.preview && view.phase === 'playing') {
    const groups = view.preview.groups, x = LAYOUT.preview.x, y = LAYOUT.preview.y;
    const w = 74 + groups.length * 50, hh = 36;
    panel(g, x, y, w, hh, 9);
    text(g, view.preview.wave === view.waveCount ? 'BOSS' : `Wave ${view.preview.wave}`, x + 9, y + 12, { size: 12, color: view.preview.wave === view.waveCount ? TEXT_BAD : WOOD });
    text(g, view.countdown != null ? `${Math.ceil(view.countdown / 10)}s` : 'next', x + 9, y + 26, { size: 12 });
    groups.forEach((gr, i) => {
      const gx = x + 74 + i * 50;
      R.drawIcon(g, gr.kind === 'husk' ? 'husk3' : gr.kind, gx + 10, y + 18, 24);
      text(g, `x${gr.count}`, gx + 24, y + 22, { size: 12 });
    });
  }
  // entry marker: chevrons marching into the road, brighter while the countdown runs
  const e = S.entry, live = view.countdown != null, a = live ? 1 : 0.45;
  g.save(); g.globalAlpha = a;
  for (let i = 0; i < 3; i++) {
    const ph = ((now * 1.6 + i / 3) % 1), x = e.x + 6 + ph * 40, al = Math.sin(ph * Math.PI);
    g.globalAlpha = a * al; g.fillStyle = live ? GOLD : PARCH; g.strokeStyle = INK; g.lineWidth = 2.5; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x - 6, e.y - 10); g.lineTo(x + 6, e.y); g.lineTo(x - 6, e.y + 10); g.lineTo(x - 2, e.y); g.closePath(); g.fill(); g.stroke();
  }
  g.restore();
  if (live && view.countdown < 50) {
    const k = (now * 2) % 1; ring(g, e.x + 18, e.y, 16 + k * 14, BAD, [], 1 - k);
  }
}

// ---------- targeting, rally drag ----------
/** Touch only: the Cancel button beside the abilities while aiming or placing a flag (Esc or right-click elsewhere),
 *  with what to tap next and, for an ability, what it does (touch has no hover to read that from). */
export function drawTouchCancel(g, mode, name = '', blurb = '') {
  const b = LAYOUT.cancel;
  button(g, b, (cx, cy) => {
    const x = b.x + 17; g.strokeStyle = BAD; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - 5, cy - 5); g.lineTo(x + 5, cy + 5); g.moveTo(x + 5, cy - 5); g.lineTo(x - 5, cy + 5); g.stroke();
    text(g, 'Cancel', b.x + 30, cy + 1, { size: 14 });
  });
  const x = b.x + b.w + 12, cy = b.y + b.h / 2 + 1;
  text(g, mode === 'target' ? `${name}: tap the road to cast` : 'Tap the road inside the ring', x, blurb ? cy - 7 : cy, { size: 14, color: PARCH, stroke: INK, lw: 4 });
  if (blurb) text(g, blurb, x, cy + 10, { size: 11, weight: 700, color: PARCH, stroke: INK, lw: 3 });
}
export function drawTarget(g, x, y, r, ok, label) {
  ring(g, x, y, r, ok ? RAIN : BAD, [6, 5], 1, ok ? '#5aa9e633' : '#d0453a22');
  g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.stroke();
  text(g, ok ? label : 'Cast on the road', x, y - r - 12, { size: 12, align: 'center', color: ok ? PARCH : '#ffd9d2', stroke: INK, lw: 4 });
}
export function drawFlagHandle(g, x, y, now) {
  const bob = Math.sin(now * 5) * 1.5;
  flagGlyph(g, x + 4, y - 12 + bob, 1.15, BAD);
  text(g, 'drag', x + 6, y - 36 + bob, { size: 10, align: 'center', color: PARCH, stroke: INK, lw: 3 });
}
export function drawRallyDrag(g, S, plot, x, y, ok) {
  const p = S.plots[plot];
  drawRange(g, p.x, p.y, S.rallyRange, ok ? GOOD : BAD);
  g.save(); g.setLineDash([4, 5]); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(x, y); g.stroke(); g.restore();
  flagGlyph(g, x, y, 1.2, ok ? GOOD : BAD);
}

// ---------- introduction card + banners ----------
// Slides up at the bottom centre; it never blocks the battlefield: it fades while the pointer or a menu is
// over it, and only its small close button takes clicks.
export function drawIntro(g, R, card, now, faded = false) {
  const age = now - card.t0, life = card.life ?? 5.5;
  const kin = Math.min(1, age / 0.28), kout = card.closing != null ? Math.min(1, (now - card.closing) / 0.18) : Math.max(0, (age - life + 0.2) / 0.2);
  const x = 200, w = 400, h = 92, rest = 540 - h - 10;
  const y = 560 - (560 - rest) * easeOutBack(kin) + 120 * easeInQuad(kout), C = COPY.enemies[card.kind] || { name: card.kind, card: '', tip: '' };
  card.fade = (card.fade ?? 1) + ((faded ? 0.22 : 1) - (card.fade ?? 1)) * 0.2;
  g.save(); g.globalAlpha = card.fade;
  panel(g, x, y, w, h, 12);
  g.fillStyle = PARCH2; g.beginPath(); g.arc(x + 46, y + h / 2, 32, 0, Math.PI * 2); g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
  R.drawIcon(g, card.kind === 'husk' ? 'husk3' : card.kind, x + 46, y + h / 2, 46);
  text(g, 'NEW PEST', x + 90, y + 14, { size: 12, color: TEXT_BAD });
  text(g, C.name, x + 90, y + 30, { size: 18 });
  const lines = wrap(g, C.card, w - 104, 12).slice(0, 2);
  lines.forEach((l, i) => text(g, l, x + 90, y + 50 + i * 14, { size: 12, weight: 600, color: '#4a3424' }));
  text(g, C.tip, x + 90, y + 52 + lines.length * 14 + 2, { size: 11, weight: 700, color: TEXT_GOOD });
  if (card.held) text(g, 'Speed held at 1x while you read', x + w - 30, y + 14, { size: 10, weight: 700, color: WOOD, align: 'right' });
  // countdown sliver
  g.fillStyle = WOOD; g.fillRect(x + 12, y + h - 5, (w - 24) * Math.max(0, 1 - age / life), 2);
  const cx = x + w - 14, cy = y + 14;
  g.fillStyle = PARCH2; g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.moveTo(cx - 4, cy - 4); g.lineTo(cx + 4, cy + 4); g.moveTo(cx + 4, cy - 4); g.lineTo(cx - 4, cy + 4); g.stroke();
  g.restore();
  return { x, y, w, h, close: { x: cx, y: cy, r: 22 }, done: kout >= 1 };
}

// ---------- first-run coach ----------
// A parchment strip under the top bar (numbered tip + the keyboard way to do it) plus a bouncing pointer at
// the thing to use. The strip is click-through except its close button, which hides all tips for good.
// When a step is done a short "Nice!" tick replaces it. The strip ends at x 636, clear of the top plot at
// (670, 72), and starts no further left than `minX` (right of the next-wave preview). `pointer` false draws the
// strip alone.
export function drawCoach(g, c, now, t0, okAt, reduced, minX = 0, pointer = true) {
  if (!c) {
    const k = (now - okAt) / 0.7; if (k >= 1) return null;
    g.save(); g.globalAlpha = 1 - k; panel(g, 430, 42, 100, 26, 13, '#e6f4d4', 2);
    g.strokeStyle = GOOD; g.lineWidth = 3.5; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(446, 55); g.lineTo(451, 60); g.lineTo(460, 49); g.stroke();
    text(g, 'Nice!', 492, 56, { size: 13, align: 'center', color: TEXT_GOOD }); g.restore();
    return null;
  }
  const age = now - t0, kin = reduced ? 1 : Math.min(1, age / 0.25);
  g.font = '800 13px "Trebuchet MS", Verdana, sans-serif'; const tw = g.measureText(c.text).width;
  g.font = '700 10px "Trebuchet MS", Verdana, sans-serif'; const kw = c.keys ? g.measureText(c.keys).width : 0;
  const w = Math.max(tw, kw) + 74, h = c.keys ? 40 : 28, x = Math.max(minX, 636 - w), y = 40 - (1 - kin) * 12;
  g.save(); g.globalAlpha = kin;
  panel(g, x, y, w, h, 12);
  g.fillStyle = GOLD; g.beginPath(); g.arc(x + 22, y + h / 2, 11, 0, Math.PI * 2); g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  text(g, `${c.n}`, x + 22, y + h / 2 + 1, { size: 12, align: 'center' });
  text(g, c.text, x + 40, y + (c.keys ? 14 : h / 2 + 1), { size: 13 });
  if (c.keys) text(g, c.keys, x + 40, y + 30, { size: 10, weight: 700, color: WOOD });
  const cx = x + w - 16, cy = y + h / 2;
  g.fillStyle = PARCH2; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.moveTo(cx - 3.5, cy - 3.5); g.lineTo(cx + 3.5, cy + 3.5); g.moveTo(cx + 3.5, cy - 3.5); g.lineTo(cx - 3.5, cy + 3.5); g.stroke();
  // pointer at the target: a pulsing ring (plots) and a bouncing gold arrow
  if (pointer) {
    if (c.ring) { const p = reduced ? 0.5 : (now * 1.4) % 1; ring(g, c.ring.x, c.ring.y, c.ring.r + p * 10, GOLD, [], 0.9 * (1 - p) + 0.1); }
    const bob = reduced ? 0 : Math.abs(Math.sin(now * 4)) * 7;
    g.translate(c.x, c.y - bob); g.fillStyle = GOLD; g.strokeStyle = INK; g.lineWidth = 2.5; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(11, -12); g.lineTo(4, -12); g.lineTo(4, -24); g.lineTo(-4, -24); g.lineTo(-4, -12); g.lineTo(-11, -12); g.closePath(); g.fill(); g.stroke();
  }
  g.restore();
  return { x, y, w, h, close: { x: cx, y: cy, r: 22 } };
}
export function drawBanner(g, b, now) {
  const age = now - b.t0, life = b.big ? 2.2 : 1.5; if (age > life) return false;
  const kin = Math.min(1, age / 0.25), kout = Math.max(0, (age - life + 0.35) / 0.35);
  g.save(); g.globalAlpha = 1 - kout; g.translate(480, b.big ? 200 : 150); const s = (b.big ? 1.1 : 0.9) * (0.6 + 0.4 * easeOutBack(kin)); g.scale(s, s);
  text(g, b.text, 0, 0, { size: b.big ? 40 : 30, align: 'center', color: b.color ?? PARCH, stroke: INK, lw: 7 });
  if (b.sub) text(g, b.sub, 0, 30, { size: 15, align: 'center', color: PARCH, stroke: INK, lw: 4 });
  g.restore(); return true;
}
export function drawTowerTag(g, view, plot) {
  const t = view.towers[plot], p = view.static.plots[plot]; if (!t) return;
  const name = t.spec ? (COPY.specs[t.spec]?.name ?? t.spec) : (COPY.towers[t.kind]?.name ?? t.kind);
  const s = `${name} · Lv ${t.level}`; g.font = '800 12px "Trebuchet MS", Verdana, sans-serif';
  const w = g.measureText(s).width + 16, y = p.y + 34 > 520 ? p.y - 52 : p.y + 34;
  panel(g, p.x - w / 2, y, w, 20, 8, PARCH, 2); text(g, s, p.x, y + 10, { size: 12, align: 'center' });
}
