// Marrow Road — procedural Canvas renderer (RENDER contract, design/contract.md).
// Pure drawing into a 2D context: no DOM, no audio, no Math.random, no per-frame allocation
// beyond the reusable sort list. `time` is seconds since the scene began.
//
//   createRenderer() -> { drawBackground(g, S), drawWorld(g, view, scene, time), drawIcon(g, kind, x, y, size) }

const TAU = Math.PI * 2;

const C = {
  ink: '#2b1d14',
  shadow: 'rgba(43,29,20,0.20)',
  shadowWeak: 'rgba(43,29,20,0.11)',
  grass: '#8fbf5a',
  grassLight: '#a6d16b',
  grassDark: '#6e9e43',
  road: '#d9a866',
  roadEdge: '#b8834a',
  rut: '#c99556',
  soil: '#7a4f2c',
  rim: '#a06a3c',
  parchment: '#f6e7c1',
  parchmentDark: '#e2c98f',
  wood: '#8a5a33',
  woodDark: '#6b4326',
  woodLight: '#a9713f',
  good: '#5fae3e',
  bad: '#d0453a',
  gold: '#f2c230',
  pea: '#6fbf3a',
  peaDark: '#4d8f27',
  magic: '#b98cff',
  splash: '#f08a24',
  rain: '#5aa9e6',
  straw: '#e8c56a',
  strawDark: '#c99b3f',
  cloth: '#cf6b3f',
  clothDark: '#a84e2b',
  pumpkin: '#f08a24',
  pumpkinDark: '#cf6b12',
  leaf: '#6e9e43',
  leafDark: '#4d752c',
  beetle: '#a04a2e',
  beetleDark: '#7a3420',
  aphid: '#b7d98a',
  aphidDark: '#7f9e55',
  slug: '#d8c29b',
  plate: '#8f9fb3',
  plateDark: '#6d7d92',
  gnat: '#4b3a50',
  gnatDark: '#332533',
  mole: '#7b5a45',
  mound: '#8a5f3c',
  nose: '#f2a0a8',
  husk: '#d8b98a',
  huskDark: '#b28a5c',
  cater: '#7fbf4a',
  caterLight: '#b8dd7a',
  caterDark: '#5d9634',
  bird: '#3a2b30',
  birdWing: '#4d3a42',
};

const TOWER_KIND = { scarecrow: 1, pea: 1, lantern: 1, mortar: 1 };
const SPEC_KIND = {
  veterans: 'scarecrow', crowkeeper: 'scarecrow',
  volley: 'pea', sniper: 'pea',
  chain: 'lantern', glow: 'lantern',
  cluster: 'mortar', sticky: 'mortar',
};
const ENEMY_KIND = {
  beetle: 1, aphid: 1, snail: 1, gnat: 1, mole: 1, husk: 1, caterpillar: 1,
  husk1: 1, husk2: 1, husk3: 1,
};

// ---------- deterministic helpers ----------
function hash(n) {
  n = Math.imul(((n | 0) ^ 0x9e3779b9), 0x85ebca6b);
  n ^= n >>> 13;
  n = Math.imul(n, 0xc2b2ae35);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
const phaseOf = (id, salt) => hash((id | 0) * 31 + (salt | 0) * 977) * TAU;
const clamp01 = v => { v = +v || 0; return v < 0 ? 0 : v > 1 ? 1 : v; };
function easeOutBack(k) {
  const c1 = 1.70158, c3 = c1 + 1, p = k - 1;
  return 1 + c3 * p * p * p + c1 * p * p;
}
function nearestRoadDistance(x, y, road) {
  let best = Infinity;
  for (let i = 0; i < road.length - 1; i++) {
    const ax = road[i][0], ay = road[i][1], bx = road[i + 1][0], by = road[i + 1][1];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    let t = ((x - ax) * dx + (y - ay) * dy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t - x, py = ay + dy * t - y;
    const d = px * px + py * py;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// ---------- drawing primitives ----------
function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, Math.max(0.01, r), 0, TAU); }
function oval(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, TAU); }
function rrect(g, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.arcTo(x + w, y, x + w, y + rr, rr);
  g.lineTo(x + w, y + h - rr);
  g.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  g.lineTo(x + rr, y + h);
  g.arcTo(x, y + h, x, y + h - rr, rr);
  g.lineTo(x, y + rr);
  g.arcTo(x, y, x + rr, y, rr);
  g.closePath();
}
function paint(g, fill, lw) {
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (lw) { g.strokeStyle = C.ink; g.lineWidth = lw; g.stroke(); }
}
function shadow(g, x, y, rx, ry, weak) {
  g.fillStyle = weak ? C.shadowWeak : C.shadow;
  oval(g, x, y, rx, ry, 0); g.fill();
}
function line(g, x1, y1, x2, y2, color, w) {
  g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}
function strawTuft(g, x, y, dir) {
  g.strokeStyle = C.strawDark; g.lineWidth = 1.5; g.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + dir * (3.4 + i * 1.8), y - 1.6 + i * 1.2);
    g.stroke();
  }
}
function leaf(g, x, y, rot, len, wid) {
  g.save(); g.translate(x, y); g.rotate(rot);
  oval(g, 0, 0, len, wid, 0); paint(g, C.leaf, 1.5);
  line(g, -len + 1.5, 0, len - 1.5, 0, C.leafDark, 1);
  g.restore();
}
function pennant(g, x, y, dir) {
  line(g, x, y, x, y - 12, C.ink, 2);
  g.beginPath(); g.moveTo(x, y - 12); g.lineTo(x + dir * 9, y - 8.5); g.lineTo(x, y - 5); g.closePath();
  paint(g, C.cloth, 1.8);
}
function miniCrow(g, x, y, sc) {
  g.save(); g.translate(x, y); g.scale(sc, sc);
  g.beginPath(); g.moveTo(-4, 0); g.lineTo(-10, -3); g.lineTo(-9, 2.5); g.closePath(); paint(g, C.bird, 1.5);
  oval(g, 0, 0, 5, 3.4, 0); paint(g, C.bird, 1.7);
  circle(g, 4.5, -1.6, 2.7); paint(g, C.bird, 1.4);
  g.beginPath(); g.moveTo(6.8, -1.8); g.lineTo(10, -0.8); g.lineTo(6.8, 0.4); g.closePath(); paint(g, C.gold, 1);
  circle(g, 5.1, -2.3, 0.55); g.fillStyle = C.parchment; g.fill();
  oval(g, -1, -1.4, 3, 1.9, -0.25); paint(g, C.birdWing, 1.1);
  g.restore();
}
function drawPumpkin(g, x, y, r, rot) {
  g.save(); g.translate(x, y); g.rotate(rot || 0);
  oval(g, 0, 0, r, r * 0.84, 0); paint(g, C.pumpkin, 2.1);
  g.strokeStyle = C.pumpkinDark; g.lineWidth = 1.3;
  g.beginPath(); g.moveTo(-r * 0.5, -r * 0.56); g.quadraticCurveTo(-r * 0.16, 0, -r * 0.5, r * 0.56); g.stroke();
  g.beginPath(); g.moveTo(r * 0.5, -r * 0.56); g.quadraticCurveTo(r * 0.16, 0, r * 0.5, r * 0.56); g.stroke();
  rrect(g, -1.6, -r * 1.08, 3.2, 5, 1.2); paint(g, C.leaf, 1.2);
  g.fillStyle = 'rgba(255,246,220,0.28)'; oval(g, -r * 0.3, -r * 0.32, r * 0.36, r * 0.17, -0.5); g.fill();
  g.restore();
}
function crowFlying(g, x, y, time, phase, scale) {
  const flap = Math.sin(time * 22 + phase);
  shadow(g, x, y + 6, 5, 2.2, true);
  g.save(); g.translate(x, y - 11); g.scale(scale, scale);
  g.beginPath(); g.moveTo(-3, 0); g.lineTo(-11, -3.5); g.lineTo(-9, 3); g.closePath(); paint(g, C.bird, 1.4);
  oval(g, 0, 0, 6, 3.6, 0); paint(g, C.bird, 1.8);
  circle(g, 5.2, -1.8, 2.9); paint(g, C.bird, 1.5);
  g.beginPath(); g.moveTo(7.4, -2); g.lineTo(11, -0.8); g.lineTo(7.4, 0.5); g.closePath(); paint(g, C.gold, 1);
  circle(g, 5.7, -2.5, 0.6); g.fillStyle = C.parchment; g.fill();
  g.save(); g.translate(-0.5, -2.2); g.rotate(-0.35 - flap * 0.55);
  oval(g, -1, 0, 6.2, 2.5, -0.25); paint(g, C.birdWing, 1.2);
  g.restore();
  g.save(); g.translate(0.6, 1.4); g.rotate(0.25 + flap * 0.4);
  oval(g, 1, 0, 5.2, 2.1, 0.2); paint(g, C.birdWing, 1.1);
  g.restore();
  g.restore();
}

// ---------- background ----------
function offsetPoints(road, off) {
  const out = [];
  for (let i = 0; i < road.length; i++) {
    const p = road[i], a = road[Math.max(0, i - 1)], b = road[Math.min(road.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    out.push([p[0] - (dy / len) * off, p[1] + (dx / len) * off]);
  }
  return out;
}
function strokePath(g, pts, color, w, dash) {
  g.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) g.moveTo(pts[i][0], pts[i][1]);
    else g.lineTo(pts[i][0], pts[i][1]);
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = color; g.lineWidth = w;
  if (dash) g.setLineDash(dash);
  g.stroke();
  if (dash) g.setLineDash([]);
}
function roadWalk(road, step, fn) {
  let carry = 0, dist = 0;
  for (let i = 0; i < road.length - 1; i++) {
    const ax = road[i][0], ay = road[i][1], bx = road[i + 1][0], by = road[i + 1][1];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    if (len <= 0.0001) continue;
    const tx = dx / len, ty = dy / len;
    let t = carry;
    while (t < len) {
      fn(ax + tx * t, ay + ty * t, dist + t, tx, ty);
      t += step;
    }
    dist += len;
    carry = t - len;
  }
}
function drawTuft(g, x, y, tone, s) {
  g.strokeStyle = tone; g.lineWidth = 1.8; g.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    g.beginPath();
    g.moveTo(x + i * 2.1, y);
    g.quadraticCurveTo(x + i * 3.2, y - 5.4 * s, x + i * 5.2, y - 8.4 * s);
    g.stroke();
  }
}
function drawFlower(g, x, y, color, s) {
  line(g, x, y, x, y - 7 * s, C.leafDark, 1.2);
  const petals = 5;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * TAU + 0.4;
    oval(g, x + Math.cos(a) * 2.6 * s, y - 7 * s + Math.sin(a) * 2.6 * s, 2.2 * s, 1.6 * s, a);
    g.fillStyle = color; g.fill();
  }
  circle(g, x, y - 7 * s, 1.3 * s); g.fillStyle = C.gold; g.fill();
}
function drawBush(g, x, y, r, seed) {
  shadow(g, x, y + r * 0.4, r * 1.15, r * 0.36, true);
  const cols = [C.grassDark, C.leaf, C.grassDark];
  for (let i = 0; i < 3; i++) {
    const ox = (hash(seed + i * 5) - 0.5) * r * 1.2;
    const oy = -r * 0.5 + (hash(seed + i * 7) - 0.3) * r * 0.6;
    circle(g, x + ox, y + oy, r * (0.56 + hash(seed + i * 3) * 0.22));
    paint(g, cols[i], 2.4);
  }
  g.fillStyle = 'rgba(255,246,220,0.16)'; oval(g, x - r * 0.3, y - r * 0.85, r * 0.5, r * 0.22, -0.3); g.fill();
}
function drawCabbage(g, x, y, s, seed) {
  g.save(); g.translate(x, y); g.scale(s, s);
  shadow(g, 0, 2.6, 6.4, 2.2, true);
  for (let i = 0; i < 4; i++) {
    const a = -0.7 + i * 0.55 + (hash(seed + i * 9) - 0.5) * 0.25;
    g.save(); g.translate(Math.cos(a) * 3.2, Math.sin(a) * 1.8 + 0.6); g.rotate(a * 0.6);
    oval(g, 0, 0, 4.6, 2.8, 0); paint(g, i % 2 ? C.leaf : C.grassDark, 1.3);
    g.restore();
  }
  circle(g, 0, -1.2, 3.1); paint(g, '#a9cf6b', 1.4);
  g.strokeStyle = 'rgba(43,29,20,0.35)'; g.lineWidth = 0.9;
  g.beginPath(); g.moveTo(-1.8, -1.8); g.quadraticCurveTo(0, -3.4, 1.8, -1.8); g.stroke();
  g.restore();
}
function drawFence(g, x, y, horizontal, len, seed) {
  const posts = Math.max(2, Math.round(len / 22) + 1);
  const step = len / (posts - 1);
  const px = i => (horizontal ? x + i * step : x);
  const py = i => (horizontal ? y : y + i * step);
  g.lineCap = 'round';
  for (let i = 0; i < posts; i++) {
    const ax = px(i), ay = py(i);
    shadow(g, ax, ay + 1, 4, 1.6, true);
    rrect(g, ax - 2.2, ay - 15, 4.4, 15, 1.6); paint(g, C.wood, 2);
    g.fillStyle = C.woodLight; rrect(g, ax - 1.2, ay - 13.5, 1.4, 11, 1); g.fill();
  }
  const x2 = px(posts - 1), y2 = py(posts - 1);
  for (let r = 0; r < 2; r++) {
    const off = r === 0 ? -10.5 : -4.5;
    if (horizontal) {
      line(g, x, y + off, x2, y2 + off, C.ink, 4.2);
      line(g, x, y + off, x2, y2 + off, C.woodLight, 2);
    } else {
      line(g, x + off, y, x2 + off, y2, C.ink, 4.2);
      line(g, x + off, y, x2 + off, y2, C.woodLight, 2);
    }
  }
  if (hash(seed) > 0.5) drawFlower(g, x + len * 0.6, y + (horizontal ? 4 : 8), C.parchment, 0.8);
}
function drawFair(g, fair) {
  const gx = fair.x - 34, gy = fair.y - 20;
  const postTop = gy - 48 - 30, postBottom = gy + 48 - 30;

  // striped marquee tent above the road
  const tx = fair.x - 4, baseY = fair.y - 96;
  const roofR = 30, wallW = 52, wallH = 19;
  shadow(g, tx, baseY + 2, wallW * 0.56, 5.4, true);
  line(g, tx - roofR + 2, baseY - wallH, tx - roofR - 7, baseY + 7, C.ink, 1.3);
  line(g, tx + roofR - 2, baseY - wallH, tx + roofR + 7, baseY + 7, C.ink, 1.3);
  rrect(g, tx - wallW / 2, baseY - wallH, wallW, wallH, 2.4);
  g.fillStyle = C.parchment; g.fill();
  g.save();
  rrect(g, tx - wallW / 2, baseY - wallH, wallW, wallH, 2.4); g.clip();
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 ? C.cloth : C.parchment;
    g.fillRect(tx - wallW / 2 + i * (wallW / 5), baseY - wallH, wallW / 5 + 0.5, wallH);
  }
  g.restore();
  rrect(g, tx - wallW / 2, baseY - wallH, wallW, wallH, 2.4);
  g.strokeStyle = C.ink; g.lineWidth = 2.6; g.stroke();
  g.beginPath(); g.moveTo(tx - 8, baseY); g.lineTo(tx - 8, baseY - 9);
  g.quadraticCurveTo(tx, baseY - 19, tx + 8, baseY - 9); g.lineTo(tx + 8, baseY); g.closePath();
  paint(g, '#4a2a1a', 2);
  g.fillStyle = 'rgba(255,246,220,0.22)'; oval(g, tx - 2.5, baseY - 8, 2.6, 4, 0); g.fill();
  g.save();
  g.beginPath(); g.moveTo(tx - roofR, baseY - wallH); g.arc(tx, baseY - wallH, roofR, Math.PI, 0); g.closePath(); g.clip();
  const wedges = 10;
  for (let i = 0; i < wedges; i++) {
    const a0 = Math.PI + (i / wedges) * Math.PI, a1 = Math.PI + ((i + 1) / wedges) * Math.PI;
    g.beginPath(); g.moveTo(tx, baseY - wallH); g.arc(tx, baseY - wallH, roofR, a0, a1); g.closePath();
    g.fillStyle = i % 2 ? C.parchment : C.cloth; g.fill();
  }
  g.restore();
  g.beginPath(); g.arc(tx, baseY - wallH, roofR, Math.PI, 0); g.closePath();
  g.strokeStyle = C.ink; g.lineWidth = 3; g.stroke();
  line(g, tx - roofR, baseY - wallH, tx + roofR, baseY - wallH, C.ink, 2.4);
  circle(g, tx, baseY - wallH - roofR, 3); paint(g, C.woodDark, 1.6);
  pennant(g, tx, baseY - wallH - roofR - 2, 1);

  // produce crate beside the tent
  const cx = fair.x - 84, cy = fair.y - 120;
  shadow(g, cx, cy + 2, 12, 3.4, true);
  rrect(g, cx - 11, cy - 12, 22, 12, 2.5); paint(g, C.wood, 2.2);
  line(g, cx - 11, cy - 6, cx + 11, cy - 6, 'rgba(43,29,20,0.35)', 1);
  drawPumpkin(g, cx - 4.4, cy - 13, 4.6, 0.2);
  drawPumpkin(g, cx + 4.2, cy - 13.4, 4, -0.3);
  leaf(g, cx + 0.5, cy - 17, -0.5, 4, 2);

  // gate posts on both sides of the road
  for (let s = -1; s <= 1; s += 2) {
    const px = gx, py = gy + s * 48;
    shadow(g, px, py + 1, 6.4, 2.4, true);
    oval(g, px, py, 7.4, 2.8, 0); paint(g, C.plate, 1.8);
    rrect(g, px - 3.6, py - 31, 7.2, 31, 2.6); paint(g, C.wood, 2.6);
    line(g, px, py - 28, px, py - 5, 'rgba(43,29,20,0.3)', 1.1);
    circle(g, px, py - 33, 3.6); paint(g, C.woodLight, 1.9);
  }
  // bunting rope strung across the road between the post tops
  g.strokeStyle = C.ink; g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(gx, postTop + 4);
  g.quadraticCurveTo(gx - 8, (postTop + postBottom) / 2, gx, postBottom + 4);
  g.stroke();
  for (let i = 1; i < 9; i++) {
    const tt = i / 9;
    const fy = postTop + 4 + (postBottom - postTop) * tt;
    const fx = gx - Math.sin(tt * Math.PI) * 8;
    g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + 8, fy + 3); g.lineTo(fx, fy + 8); g.closePath();
    paint(g, i % 3 === 0 ? C.gold : i % 3 === 1 ? C.parchment : C.cloth, 1.4);
  }
  // bunting from the tent to the near gate post
  g.strokeStyle = C.ink; g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(tx - 12, baseY - wallH - 18);
  g.quadraticCurveTo(tx - 22, baseY - wallH - 4, gx, postTop + 4);
  g.stroke();
  for (let i = 1; i < 4; i++) {
    const tt = i / 4, u = 1 - tt;
    const fx = u * u * (tx - 12) + 2 * u * tt * (tx - 22) + tt * tt * gx;
    const fy = u * u * (baseY - wallH - 18) + 2 * u * tt * (baseY - wallH - 4) + tt * tt * (postTop + 4);
    g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + 7, fy + 2.5); g.lineTo(fx, fy + 7); g.closePath();
    paint(g, i % 2 ? C.gold : C.parchment, 1.2);
  }

  // pumpkins below the road
  drawPumpkin(g, fair.x - 48, fair.y + 38, 9, 0.2);
  drawPumpkin(g, fair.x + 14, fair.y + 31, 7.4, -0.2);
  drawPumpkin(g, fair.x - 6, fair.y + 44, 5.4, 0.5);
}
function drawEntry(g, entry) {
  const x = entry.x - 9, y = entry.y;
  shadow(g, x, y + 2, 24, 9, true);
  oval(g, x, y, 25, 12, 0); paint(g, C.roadEdge, 3);
  oval(g, x, y, 20, 9, 0); paint(g, '#3d2a1d', 2);
  oval(g, x - 2, y - 1, 14, 5.5, -0.08); paint(g, '#241810', 1);
  // rim stones
  for (let i = 0; i < 5; i++) {
    const a = -0.5 + i * 0.65;
    const sx = x + Math.cos(a) * 24, sy = y + Math.sin(a) * 11;
    oval(g, sx, sy, 3.4, 2.4, a); paint(g, C.plate, 1.5);
  }
  drawTuft(g, x + 24, y + 10, C.grassDark, 1);
  drawTuft(g, x + 26, y - 8, C.grassLight, 0.9);
}
function drawRoad(g, road, hw) {
  if (!road || road.length < 2) return;
  strokePath(g, road, C.roadEdge, hw * 2 + 9);
  strokePath(g, road, C.road, hw * 2);
  // faint wheel ruts
  const rutL = offsetPoints(road, -hw * 0.36), rutR = offsetPoints(road, hw * 0.36);
  g.globalAlpha = 0.55;
  strokePath(g, rutL, C.rut, 2, [12, 16]);
  strokePath(g, rutR, C.rut, 2.4, [16, 14]);
  g.globalAlpha = 1;
  // pebbly speckles
  roadWalk(road, 17, (x, y, d, tx, ty) => {
    const h = hash(d * 13 + 5);
    if (h < 0.45) return;
    const off = (hash(d * 7 + 2) - 0.5) * (hw * 2 - 12);
    const px = x - ty * off, py = y + tx * off;
    const r = 0.9 + hash(d * 3 + 1) * 1.3;
    g.fillStyle = h > 0.8 ? 'rgba(184,131,74,0.75)' : 'rgba(255,236,190,0.45)';
    oval(g, px, py, r, r * 0.7, hash(d) * 3); g.fill();
  });
}
function drawPlotSoil(g, p, pr) {
  g.save(); g.translate(p.x, p.y); g.scale(1, 0.86);
  circle(g, 0, 0, pr); paint(g, C.rim, 3);
  circle(g, 0, 0, pr - 4); g.fillStyle = C.soil; g.fill();
  g.strokeStyle = 'rgba(43,29,20,0.22)'; g.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    g.beginPath(); g.arc(-7 + i * 7, 2, 7, 0.3, 2.2); g.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const a = hash(i * 11 + p.x | 0) * TAU, r = 5 + hash(i * 7 + p.y | 0) * (pr - 12);
    g.fillStyle = i % 2 ? 'rgba(160,106,60,0.85)' : 'rgba(95,60,32,0.9)';
    circle(g, Math.cos(a) * r, Math.sin(a) * r, 1.2 + hash(i + 3) * 1.4); g.fill();
  }
  g.restore();
}
// `tufts` (optional) collects the grass tufts as [x, y, scale, tone] runs instead of baking them, so the
// renderer can draw them every frame bending in the wind.
function drawBackground(g, S, tufts) {
  if (!S) return;
  const W = (S.stage && S.stage.w) || 960, H = (S.stage && S.stage.h) || 540;
  const road = S.road || [], hw = S.roadHalfWidth || 22;
  const plots = S.plots || [], pr = S.plotRadius || 26;
  const reserved = (x, y) => y < 42 || (x < 164 && y > 466) || (x > 756 && y > 476);
  const onPlot = (x, y, pad) => {
    for (let i = 0; i < plots.length; i++) {
      const dx = x - plots[i].x, dy = y - plots[i].y, rr = pr + pad;
      if (dx * dx + dy * dy < rr * rr) return true;
    }
    return false;
  };
  const free = (x, y, pad) => !reserved(x, y) && !onPlot(x, y, pad) && nearestRoadDistance(x, y, road) > hw + pad;

  g.save();
  g.fillStyle = C.grass; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 30; i++) {
    const x = hash(i * 7 + 3) * W, y = 26 + hash(i * 7 + 5) * (H - 40);
    g.globalAlpha = 0.26;
    g.fillStyle = i % 2 ? C.grassLight : C.grassDark;
    oval(g, x, y, 34 + hash(i * 7 + 9) * 92, 14 + hash(i * 7 + 11) * 46, 0); g.fill();
  }
  g.globalAlpha = 1;
  const vg = g.createRadialGradient(W * 0.5, H * 0.52, H * 0.16, W * 0.5, H * 0.52, H * 0.82);
  vg.addColorStop(0, 'rgba(43,29,20,0)');
  vg.addColorStop(1, 'rgba(43,29,20,0.13)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);

  // bushes
  for (let i = 0; i < 18; i++) {
    const x = 22 + hash(i * 13 + 1) * (W - 44);
    const y = 52 + hash(i * 13 + 2) * (H - 84);
    if (!free(x, y, 16)) continue;
    drawBush(g, x, y, 7 + hash(i * 13 + 3) * 5, i * 17 + 3);
  }
  // fences
  const fences = [[34, 50, 0, 76], [398, 52, 0, 68], [918, 118, 1, 76], [44, 318, 1, 64], [520, 514, 0, 92]];
  for (let i = 0; i < fences.length; i++) {
    const f = fences[i], horizontal = f[2] === 0;
    let ok = true;
    for (let j = 0; j < 5 && ok; j++) {
      const px = horizontal ? f[0] + (f[3] * j) / 4 : f[0];
      const py = horizontal ? f[1] : f[1] + (f[3] * j) / 4;
      if (!free(px, py, 10)) ok = false;
    }
    if (ok) drawFence(g, f[0], f[1], horizontal, f[3], i * 31);
  }

  drawRoad(g, road, hw);

  for (let i = 0; i < plots.length; i++) drawPlotSoil(g, plots[i], pr);

  // grass edge tufts hugging the road
  roadWalk(road, 29, (x, y, d, tx, ty) => {
    const side = Math.floor(d / 29) % 2 === 0 ? 1 : -1;
    const off = hw + 4 + hash(d * 3 + 7) * 7;
    const px = x - ty * off * side, py = y + tx * off * side;
    if (reserved(px, py) || onPlot(px, py, 2)) return;
    if (tufts) tufts.push(px, py, 0.9 + hash(d) * 0.5, side > 0 ? 0 : 1);
    else drawTuft(g, px, py, side > 0 ? C.grassDark : C.grassLight, 0.9 + hash(d) * 0.5);
  });
  // tufts in the open grass
  for (let gy = 54; gy < H - 12; gy += 27) {
    for (let gx = 14; gx < W - 12; gx += 29) {
      const h = hash(Math.round(gx * 7 + gy * 13));
      if (h < 0.5) continue;
      const x = gx + (hash(Math.round(gx + gy * 3)) - 0.5) * 16;
      const y = gy + (hash(Math.round(gx * 3 + gy)) - 0.5) * 12;
      if (!free(x, y, 7)) continue;
      const s = 0.7 + hash(Math.round(x * 5 + y)) * 0.55;
      if (tufts) tufts.push(x, y, s, h > 0.78 ? 1 : 0);
      else drawTuft(g, x, y, h > 0.78 ? C.grassLight : C.grassDark, s);
    }
  }
  // flowers
  for (let i = 0; i < 34; i++) {
    const x = 18 + hash(i * 19 + 5) * (W - 36);
    const y = 48 + hash(i * 19 + 9) * (H - 62);
    if (!free(x, y, 9)) continue;
    const cols = [C.parchment, '#f2a0a8', C.gold, '#fff6d6'];
    drawFlower(g, x, y, cols[i % cols.length], 0.8 + hash(i * 5 + 2) * 0.5);
  }
  // small props: pebbles, mushrooms, cabbages
  const placed = [];
  for (let i = 0; i < 24; i++) {
    const x = 18 + hash(i * 23 + 11) * (W - 36);
    const y = 50 + hash(i * 23 + 17) * (H - 66);
    if (!free(x, y, 8)) continue;
    let crowded = false;
    for (let j = 0; j < placed.length; j++) {
      const dx = placed[j].x - x, dy = placed[j].y - y;
      if (dx * dx + dy * dy < 196) { crowded = true; break; }
    }
    if (crowded) continue;
    placed.push({ x, y });
    const kind = Math.floor(hash(i * 23 + 1) * 4);
    if (kind === 0) {
      oval(g, x, y, 3.6, 2.4, 0.3); paint(g, C.plate, 1.4);
      g.fillStyle = 'rgba(255,246,220,0.35)'; oval(g, x - 1, y - 0.8, 1.4, 0.7, 0); g.fill();
    } else if (kind === 1) {
      line(g, x, y, x, y - 5, C.parchmentDark, 2.4);
      oval(g, x, y - 6.4, 4.6, 3.2, 0); paint(g, C.bad, 1.6);
      g.fillStyle = C.parchment; circle(g, x - 1.6, y - 7, 0.9); g.fill();
      circle(g, x + 1.8, y - 5.6, 0.7); g.fill();
    } else if (kind === 2) {
      drawCabbage(g, x, y, 0.95 + hash(i * 7 + 3) * 0.35, i * 31 + 7);
    } else {
      drawTuft(g, x, y, C.grassLight, 0.8);
    }
  }
  // pressed wildflowers near the top bar edge are left out; top bar is reserved.

  if (S.fair) drawFair(g, S.fair);
  if (S.entry) drawEntry(g, S.entry);
  g.restore();
}

// ---------- towers ----------
function artScarecrow(g, t, time) {
  const lvl = t.level || 1, spec = t.spec;
  const grow = lvl >= 3 ? 1.12 : lvl >= 2 ? 1.02 : 0.9;
  g.save();
  g.scale(grow, grow);
  // dirt base
  oval(g, 0, 0, 15, 5.2, 0); paint(g, C.rim, 2.2);
  oval(g, 0, -1, 10, 3.2, 0); paint(g, C.soil, 1.4);
  // post
  rrect(g, -3.6, -46, 7.2, 46, 3); paint(g, C.wood, 2.6);
  line(g, -1.2, -40, -1.2, -6, 'rgba(43,29,20,0.3)', 1.2);
  const aim = Number.isFinite(t.aim) ? t.aim : 0;
  g.save();
  g.translate(0, -37);
  g.rotate(Math.max(-0.35, Math.min(0.35, aim)));
  // crossbar
  rrect(g, -19, -3, 38, 6, 3); paint(g, C.wood, 2.6);
  strawTuft(g, -19.4, -1, -1); strawTuft(g, 19.4, -1, 1);
  // torso
  if (spec === 'veterans') {
    rrect(g, -11, 2, 22, 24, 6); paint(g, C.straw, 3);
    line(g, -11, 9, 11, 9, C.strawDark, 2);
    line(g, -11, 18, 11, 18, C.strawDark, 2);
    oval(g, -12, 4, 6, 4.4, 0.2); paint(g, C.straw, 2.2);
    oval(g, 12, 4, 6, 4.4, -0.2); paint(g, C.straw, 2.2);
    circle(g, 0, 13, 3.2); paint(g, C.gold, 1.8);
  } else {
    g.beginPath(); g.moveTo(-10, 2); g.lineTo(10, 2); g.lineTo(7, 22); g.lineTo(-7, 22); g.closePath();
    paint(g, C.cloth, 3);
    g.strokeStyle = C.clothDark; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(-9, 7); g.lineTo(-3, 7); g.stroke();
    g.beginPath(); g.moveTo(2, 17); g.lineTo(6, 17); g.stroke();
    line(g, -8, 13, 8, 13, C.woodDark, 2.4);
    if (lvl >= 2) { rrect(g, -7, 5, 6, 5, 1); paint(g, C.clothDark, 1.4); }
    if (lvl >= 3) { rrect(g, 1, 9, 5, 5, 1); paint(g, C.parchmentDark, 1.4); }
  }
  strawTuft(g, -2, 0, -1); strawTuft(g, 2, 0, 1);
  // head
  circle(g, 0, -13, 8); paint(g, C.straw, 2.8);
  g.fillStyle = C.ink;
  circle(g, -3, -14.5, 1.15); g.fill();
  circle(g, 3, -14.5, 1.15); g.fill();
  g.strokeStyle = C.ink; g.lineWidth = 1.3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-2.6, -9.8); g.lineTo(0, -10.8); g.lineTo(2.6, -9.8); g.stroke();
  // hat
  oval(g, 0, -20.5, 12, 3.8, 0.05); paint(g, C.strawDark, 2.4);
  if (spec === 'crowkeeper') {
    g.beginPath(); g.moveTo(-6.5, -21); g.lineTo(-1, -37); g.lineTo(5.5, -21); g.closePath(); paint(g, C.straw, 2.6);
    g.strokeStyle = C.cloth; g.lineWidth = 2; g.beginPath(); g.moveTo(4, -34); g.quadraticCurveTo(12, -40, 10, -30); g.stroke();
  } else {
    g.beginPath(); g.moveTo(-6.5, -21); g.lineTo(0, -32); g.lineTo(6.5, -21); g.closePath(); paint(g, C.straw, 2.6);
    rrect(g, -6.2, -23.6, 12.4, 2.8, 1.2); paint(g, spec === 'veterans' ? C.bad : C.cloth, 1.2);
  }
  if (spec === 'crowkeeper') miniCrow(g, 12.5, -8, 0.9);
  if (lvl >= 3 && !spec) { pennant(g, -19, -5, -1); pennant(g, 19, -5, 1); }
  g.restore();
  g.restore();
}
function artPea(g, t, time) {
  const lvl = t.level || 1, spec = t.spec;
  const grow = lvl >= 3 ? 1.12 : lvl >= 2 ? 1.02 : 0.9;
  g.save();
  g.scale(grow, grow);
  // crate + soil
  rrect(g, -15, -11, 30, 11, 3); paint(g, C.wood, 2.8);
  line(g, -15, -5.5, 15, -5.5, 'rgba(43,29,20,0.35)', 1.2);
  oval(g, 0, -11, 12.5, 3.4, 0); paint(g, C.soil, 1.8);
  // stem
  g.strokeStyle = C.ink; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, -10); g.quadraticCurveTo(-4, -22, 1, -33); g.stroke();
  g.strokeStyle = C.leaf; g.lineWidth = 3.2;
  g.beginPath(); g.moveTo(0, -10); g.quadraticCurveTo(-4, -22, 1, -33); g.stroke();
  leaf(g, -3, -17, -0.8, 7, 3.2);
  leaf(g, 1, -24, 0.9, 6, 2.8);
  if (lvl >= 2) leaf(g, -4, -26, -2.4, 5, 2.4);
  if (lvl >= 3) leaf(g, 2, -30, 0.4, 6, 2.6);
  const aim = Number.isFinite(t.aim) ? t.aim : 0;
  g.save(); g.translate(1, -33); g.rotate(aim);
  if (spec === 'sniper') {
    g.strokeStyle = C.ink; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-2, 0); g.lineTo(26, 0); g.stroke();
    g.strokeStyle = '#8fcf4a'; g.lineWidth = 3.6;
    g.beginPath(); g.moveTo(-1, 0); g.lineTo(25, 0); g.stroke();
    line(g, 10, -4, 10, 4, C.woodDark, 1.6);
    line(g, 19, -3.4, 19, 3.4, C.woodDark, 1.4);
    circle(g, 10, -6, 3); paint(g, C.leaf, 1.4);
    circle(g, 25, 0, 4.4); paint(g, C.pea, 2.2);
    g.fillStyle = 'rgba(255,246,220,0.5)'; oval(g, 23.6, -1.3, 1.6, 0.8, -0.4); g.fill();
  } else if (spec === 'volley') {
    g.strokeStyle = C.ink; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(12, 0); g.stroke();
    g.strokeStyle = C.wood; g.lineWidth = 3.6;
    g.beginPath(); g.moveTo(1, 0); g.lineTo(12, 0); g.stroke();
    for (let s = -1; s <= 1; s++) {
      g.strokeStyle = C.ink; g.lineWidth = 4.6;
      g.beginPath(); g.moveTo(12, 0); g.lineTo(22, s * 7); g.stroke();
      g.strokeStyle = C.woodLight; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(12, 0); g.lineTo(22, s * 7); g.stroke();
      circle(g, 23, s * 8, 3.4); paint(g, C.pea, 1.8);
    }
    circle(g, 23, 0, 3.6); paint(g, C.pea, 1.8);
    rrect(g, -2, 2, 9, 6, 1.5); paint(g, C.woodDark, 1.4);
  } else {
    const len = lvl >= 3 ? 18 : lvl >= 2 ? 15 : 12;
    g.strokeStyle = C.ink; g.lineWidth = 6.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.45, 0); g.stroke();
    g.strokeStyle = C.wood; g.lineWidth = 3.2;
    g.beginPath(); g.moveTo(1, 0); g.lineTo(len * 0.45, 0); g.stroke();
    for (let s = -1; s <= 1; s += 2) {
      g.strokeStyle = C.ink; g.lineWidth = 6;
      g.beginPath(); g.moveTo(len * 0.45, 0); g.lineTo(len, s * 8); g.stroke();
      g.strokeStyle = C.woodLight; g.lineWidth = 3;
      g.beginPath(); g.moveTo(len * 0.45, 0); g.lineTo(len, s * 8); g.stroke();
    }
    line(g, len, -8, len, 8, C.woodDark, 2);
    circle(g, len - 2, 0, 4.9); paint(g, C.pea, 2.3);
    g.fillStyle = 'rgba(255,246,220,0.5)'; oval(g, len - 3.4, -1.5, 1.8, 0.9, -0.4); g.fill();
    if (lvl >= 2) { oval(g, len * 0.62, 7, 3.4, 4.6, 0.5); paint(g, C.peaDark, 1.6); }
  }
  g.restore();
  if (spec === 'volley') { oval(g, 13, -3, 4, 3, 0); paint(g, C.woodDark, 1.4); }
  if (spec === 'sniper') leaf(g, -9, -32, -1.9, 5, 2.2);
  g.restore();
}
function drawMoth(g, x, y, time, r) {
  const a = time * 1.9 + r;
  const mx = x + Math.cos(a) * (r + 6), my = y + Math.sin(a * 1.3) * (r + 4);
  g.save(); g.translate(mx, my); g.rotate(a);
  g.fillStyle = 'rgba(246,231,193,0.92)'; g.strokeStyle = 'rgba(43,29,20,0.45)'; g.lineWidth = 0.8;
  oval(g, -2.3, 0, 3.4, 1.6, 0); g.fill(); g.stroke();
  oval(g, 2.3, 0, 3.4, 1.6, 0); g.fill(); g.stroke();
  circle(g, 0, 0, 1.15); g.fillStyle = C.ink; g.fill();
  g.restore();
}
function drawLanternCage(g, x, y, r, time) {
  g.save();
  g.globalAlpha = 0.16; g.fillStyle = C.gold; circle(g, x, y, r + 7); g.fill();
  g.globalAlpha = 0.28; g.strokeStyle = C.magic; g.lineWidth = 1.4; circle(g, x, y, r + 4); g.stroke();
  g.globalAlpha = 1;
  line(g, x, y - r - 9, x, y - r - 3, C.ink, 1.8);
  g.beginPath();
  g.moveTo(x - r - 2.5, y - r - 4); g.lineTo(x + r + 2.5, y - r - 4);
  g.lineTo(x + r - 1, y - r + 0.5); g.lineTo(x - r + 1, y - r + 0.5); g.closePath();
  paint(g, C.woodDark, 1.8);
  circle(g, x, y, r); paint(g, C.magic, 2.2);
  circle(g, x, y, r * 0.5); paint(g, '#f6e7c1', 1);
  circle(g, x, y, r * 0.26); g.fillStyle = '#fffdf0'; g.fill(); // white-hot core
  line(g, x - r * 0.6, y - r * 0.8, x - r * 0.6, y + r * 0.8, 'rgba(43,29,20,0.3)', 1);
  line(g, x + r * 0.6, y - r * 0.8, x + r * 0.6, y + r * 0.8, 'rgba(43,29,20,0.3)', 1);
  rrect(g, x - r + 1, y + r - 1, 2 * r - 2, 3, 1); paint(g, C.woodDark, 1.6);
  line(g, x, y + r + 1.5, x, y + r + 5.5, C.cloth, 1.8);
  drawMoth(g, x, y, time, r);
  g.restore();
}
function drawGlowLantern(g, x, y, r, time) {
  g.save();
  g.strokeStyle = 'rgba(185,140,255,0.32)'; g.lineWidth = 2;
  circle(g, x, y, r + 6); g.stroke();
  circle(g, x, y, r + 11); g.stroke();
  g.strokeStyle = C.magic; g.lineWidth = 1.8;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.35;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * (r + 7), y + Math.sin(a) * (r + 7));
    g.lineTo(x + Math.cos(a) * (r + 13), y + Math.sin(a) * (r + 13));
    g.stroke();
  }
  line(g, x, y - r - 9, x, y - r - 3, C.ink, 1.8);
  g.beginPath();
  g.moveTo(x - r - 2.5, y - r - 4); g.lineTo(x + r + 2.5, y - r - 4);
  g.lineTo(x + r - 1, y - r + 0.5); g.lineTo(x - r + 1, y - r + 0.5); g.closePath();
  paint(g, C.woodDark, 1.8);
  circle(g, x, y, r + 1); paint(g, C.magic, 2.4);
  circle(g, x, y, r * 0.52); paint(g, '#f6e7c1', 1.2);
  circle(g, x, y, r * 0.28); g.fillStyle = '#fffdf0'; g.fill();
  rrect(g, x - r + 1, y + r, 2 * r - 2, 3, 1); paint(g, C.woodDark, 1.6);
  drawMoth(g, x, y, time * 1.15, r + 2);
  drawMoth(g, x, y, time * 1.6 + 2.1, r + 4);
  g.restore();
}
function artLantern(g, t, time) {
  const lvl = t.level || 1, spec = t.spec;
  const grow = lvl >= 3 ? 1.14 : lvl >= 2 ? 1.02 : 0.9;
  g.save();
  g.scale(grow, grow);
  oval(g, 0, 0, 13, 4.6, 0); paint(g, C.plate, 2.4);
  oval(g, 0, -1.4, 9, 2.8, 0); paint(g, C.plateDark, 1.4);
  rrect(g, -3.2, -30, 6.4, 30, 2.4); paint(g, C.wood, 2.4);
  line(g, -1, -26, -1, -5, 'rgba(43,29,20,0.3)', 1.1);
  circle(g, 0, -30, 3.4); paint(g, C.woodDark, 1.8);
  const aim = Number.isFinite(t.aim) ? t.aim : 0;
  const r = lvl >= 3 ? 8 : lvl >= 2 ? 7.2 : 6.4;
  if (spec === 'glow') drawGlowLantern(g, 0, -45, 8.6, time);
  else drawLanternCage(g, 0, -45, r, time);
  if (lvl >= 3 && !spec) {
    g.strokeStyle = C.ink; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -31); g.lineTo(-13, -29); g.stroke();
    g.strokeStyle = C.wood; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -31); g.lineTo(-13, -29); g.stroke();
    drawLanternCage(g, -13, -38, 5.3, time + 1.7);
  }
  g.save(); g.translate(0, -45); g.rotate(aim);
  if (spec === 'chain') {
    g.strokeStyle = 'rgba(185,140,255,0.95)'; g.lineWidth = 2.4; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(10, 0); g.lineTo(15, -5); g.lineTo(20, 3); g.lineTo(26, -4); g.stroke();
    g.fillStyle = C.magic;
    for (let i = 0; i < 3; i++) {
      const px = 12 + i * 6, py = i === 1 ? 1 : -2;
      g.beginPath(); g.moveTo(px + 3, py); g.lineTo(px, py + 3); g.lineTo(px - 3, py); g.lineTo(px, py - 3); g.closePath(); g.fill();
    }
    circle(g, 20, 3, 1.2); g.fillStyle = '#f6e7c1'; g.fill();
  } else if (spec !== 'glow') {
    g.globalAlpha = 0.5; g.fillStyle = C.magic;
    for (let i = 0; i < 3; i++) {
      const px = r + 6 + i * 4.5;
      g.beginPath(); g.moveTo(px + 2.4, 0); g.lineTo(px, 2.4); g.lineTo(px - 2.4, 0); g.lineTo(px, -2.4); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
  }
  g.restore();
  for (let i = 0; i < lvl; i++) {
    g.fillStyle = i === lvl - 1 ? C.gold : C.woodLight;
    circle(g, -3.5 + i * 3.5, 1.4, 0.9); g.fill();
  }
  g.restore();
}
function artMortar(g, t, time) {
  const lvl = t.level || 1, spec = t.spec;
  const grow = lvl >= 3 ? 1.14 : lvl >= 2 ? 1.02 : 0.9;
  g.save();
  g.scale(grow, grow);
  const pw = lvl >= 3 ? 44 : lvl >= 2 ? 40 : 36;
  shadow(g, 0, 1, pw * 0.5, 3.4, true);
  rrect(g, -pw / 2, -10, pw, 10, 3); paint(g, C.wood, 2.8);
  line(g, -pw / 2 + 2, -5, pw / 2 - 2, -5, 'rgba(43,29,20,0.35)', 1.2);
  for (let i = 0; i < 3; i++) {
    circle(g, -pw / 2 + 5 + i * 5, -2.2, 0.9); g.fillStyle = C.ink; g.fill();
  }
  line(g, -11, -10, -4, -16, C.ink, 4);
  line(g, -11, -10, -4, -16, C.wood, 2);
  line(g, 11, -10, 4, -16, C.ink, 4);
  line(g, 11, -10, 4, -16, C.wood, 2);
  const aim = Number.isFinite(t.aim) ? t.aim : 0;
  const pr = lvl >= 3 ? 13.5 : lvl >= 2 ? 12 : 10.5;
  g.save(); g.translate(0, -17); g.rotate(aim);
  circle(g, 0, 0, pr); paint(g, C.pumpkin, 3);
  g.strokeStyle = C.pumpkinDark; g.lineWidth = 1.6;
  for (let s = -1; s <= 1; s += 2) {
    g.beginPath();
    g.moveTo(s * pr * 0.5, -pr * 0.82);
    g.quadraticCurveTo(s * pr * 0.12, 0, s * pr * 0.5, pr * 0.82);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,246,220,0.28)'; oval(g, -pr * 0.28, -pr * 0.46, pr * 0.3, pr * 0.13, -0.5); g.fill();
  g.strokeStyle = C.plateDark; g.lineWidth = 2.2;
  g.beginPath(); g.arc(0, 0, pr * 0.8, -1.15, 1.15); g.stroke();
  circle(g, pr * 0.92, 0, pr * 0.48); paint(g, C.plateDark, 2.6);
  circle(g, pr * 0.96, 0, pr * 0.3); paint(g, '#2e150a', 1.4);
  g.strokeStyle = 'rgba(255,246,220,0.4)'; g.lineWidth = 1.2;
  g.beginPath(); g.arc(pr * 0.92, 0, pr * 0.4, -1.1, 0.4); g.stroke();
  rrect(g, -pr - 2, -2.6, 4.6, 5.2, 1.6); paint(g, C.leaf, 1.4);
  g.restore();
  if (lvl >= 2) drawPumpkin(g, -pw / 2 + 1, -8, 4.8, 0.2);
  if (lvl >= 3) drawPumpkin(g, pw / 2 - 1, -7, 4, -0.3);
  if (spec === 'cluster') {
    oval(g, 9, -3, 5, 3.6, 0); paint(g, C.woodDark, 1.6);
    g.fillStyle = '#a86e34';
    for (let i = 0; i < 3; i++) {
      oval(g, 5.5 + i * 3.4, -8 - (i % 2) * 2, 1.8, 1.2, 0.4); g.fill();
      g.strokeStyle = 'rgba(43,29,20,0.5)'; g.lineWidth = 0.8; g.stroke();
    }
    g.strokeStyle = C.woodDark; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(6, -3); g.lineTo(6, 0); g.stroke();
  }
  if (spec === 'sticky') {
    oval(g, -pw / 2 + 1, 0, 9, 3.4, 0); g.fillStyle = 'rgba(217,154,43,0.8)'; g.fill();
    g.strokeStyle = 'rgba(43,29,20,0.35)'; g.lineWidth = 1.2; g.stroke();
    rrect(g, -pw / 2 - 2, -9, 8, 9, 2); paint(g, '#b97a28', 1.7);
    line(g, -pw / 2 + 1.5, -9, -pw / 2 + 1.5, -5.5, 'rgba(255,246,220,0.65)', 1.4);
    g.beginPath(); g.moveTo(-pw / 2 + 2, -8); g.quadraticCurveTo(-pw / 2 + 6, -4, -pw / 2 + 2, -1);
    g.strokeStyle = '#d99a2b'; g.lineWidth = 1.6; g.stroke();
  }
  g.restore();
}
function drawTowerArt(g, t, time) {
  if (!t) return;
  if (t.kind === 'scarecrow') artScarecrow(g, t, time);
  else if (t.kind === 'pea') artPea(g, t, time);
  else if (t.kind === 'lantern') artLantern(g, t, time);
  else if (t.kind === 'mortar') artMortar(g, t, time);
}

// ---------- enemies ----------
function bodyRadius(e) {
  switch (e.kind) {
    case 'beetle': return 10;
    case 'aphid': return 4.5;
    case 'snail': return 12.5;
    case 'gnat': return 7;
    case 'mole': return 9;
    case 'husk': return e.layer === 2 ? 9.6 : e.layer === 1 ? 7.8 : 11.4;
    case 'caterpillar': return 15;
    default: return 9;
  }
}
function artBeetle(g, e, time, phase) {
  const step = Math.sin(time * 10 + phase);
  g.strokeStyle = C.ink; g.lineWidth = 2; g.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    const lx = i * 4, spread = i === 0 ? 2 : 1.4;
    g.beginPath(); g.moveTo(lx, 4.6); g.lineTo(lx - 2 + step * spread, 9.6); g.stroke();
    g.beginPath(); g.moveTo(lx, -4.6); g.lineTo(lx - 2 - step * spread, -9.6); g.stroke();
  }
  g.beginPath(); g.moveTo(8, -3); g.quadraticCurveTo(11, -7, 13.4, -4.8); g.stroke();
  g.beginPath(); g.moveTo(8, 3); g.quadraticCurveTo(11, 7, 13.4, 4.8); g.stroke();
  oval(g, 0, 0, 10, 7.2, 0); paint(g, C.beetle, 2.6);
  circle(g, 8.4, 0, 4.2); paint(g, C.beetleDark, 2.2);
  g.strokeStyle = 'rgba(43,29,20,0.5)'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(-8.4, 0); g.lineTo(3.6, 0); g.stroke();
  g.fillStyle = 'rgba(255,246,220,0.34)'; oval(g, -3.4, -3.2, 3.6, 1.5, -0.4); g.fill();
}
function artAphid(g, e, time, phase) {
  const step = Math.sin(time * 13 + phase);
  g.strokeStyle = C.aphidDark; g.lineWidth = 1.1; g.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    g.beginPath(); g.moveTo(i * 1.8, 2.2); g.lineTo(i * 2.2 - 1.4, 5.2 + step * 0.7); g.stroke();
    g.beginPath(); g.moveTo(i * 1.8, -2.2); g.lineTo(i * 2.2 - 1.4, -5.2 - step * 0.7); g.stroke();
  }
  circle(g, 0, 0, 4.3); paint(g, C.aphid, 1.6);
  circle(g, 3.4, 0, 2.4); paint(g, C.aphidDark, 1.3);
  g.fillStyle = 'rgba(255,255,240,0.6)'; circle(g, -1.3, -1.5, 1.1); g.fill();
}
function artSnail(g, e, time, phase) {
  oval(g, 2, 3.4, 11.5, 5.6, 0); paint(g, C.slug, 2.4);
  g.beginPath(); g.moveTo(10, 0); g.quadraticCurveTo(15, -3, 14.6, -6.6); g.strokeStyle = C.ink; g.lineWidth = 2.4; g.stroke();
  g.fillStyle = C.slug; circle(g, 13.8, -7.6, 0.9); g.fill();
  g.strokeStyle = C.ink; g.lineWidth = 1.3;
  g.beginPath(); g.moveTo(11, -2); g.lineTo(13, -6); g.stroke();
  g.beginPath(); g.moveTo(13, -1); g.lineTo(15.4, -4.6); g.stroke();
  circle(g, -2, -2, 8.6); paint(g, C.plate, 2.6);
  g.strokeStyle = 'rgba(43,29,20,0.55)'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(-2, -2, 5.6, 0.5, 4.1); g.stroke();
  g.beginPath(); g.arc(-2, -2, 2.6, 2.2, 5.5); g.stroke();
  g.fillStyle = 'rgba(255,246,220,0.3)'; oval(g, -4.2, -5, 3, 1.3, -0.5); g.fill();
}
function artGnat(g, e, time, phase) {
  const flap = Math.sin(time * 26 + phase) * 0.55;
  g.fillStyle = 'rgba(246,231,193,0.6)'; g.strokeStyle = 'rgba(43,29,20,0.45)'; g.lineWidth = 1;
  g.save(); g.translate(-1.6, -3.4); g.rotate(-0.6 + flap);
  oval(g, 0, 0, 8.4, 3); g.fill(); g.stroke(); g.restore();
  g.save(); g.translate(-1.6, 3.4); g.rotate(0.6 - flap);
  oval(g, 0, 0, 8.4, 3); g.fill(); g.stroke(); g.restore();
  oval(g, 0, 0, 7, 4.4, 0); paint(g, C.gnat, 2);
  circle(g, 6.2, 0, 3.2); paint(g, C.gnatDark, 1.6);
  g.beginPath(); g.moveTo(8.6, 0); g.lineTo(11.4, -1.2); g.lineTo(11.4, 1.2); g.closePath(); paint(g, C.ink, 0.8);
  g.strokeStyle = C.ink; g.lineWidth = 1.2;
  for (let i = 0; i < 2; i++) {
    g.beginPath(); g.moveTo(-1 + i * 3, 3); g.lineTo(-2 + i * 3, 6.4); g.stroke();
    g.beginPath(); g.moveTo(-1 + i * 3, -3); g.lineTo(-2 + i * 3, -6.4); g.stroke();
  }
}
function artMoleMound(g, e, time, phase) {
  const breathe = 1 + Math.sin(time * 2.6 + phase) * 0.045;
  g.save(); g.scale(1, breathe);
  oval(g, 0, 0, 14, 8.4, 0); paint(g, C.mound, 2.6);
  circle(g, -8, -2.6, 4.2); paint(g, C.mound, 1.8);
  circle(g, 7.4, -3.2, 3.6); paint(g, C.mound, 1.6);
  g.strokeStyle = 'rgba(43,29,20,0.45)'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(-12, 1); g.quadraticCurveTo(-6, -4, 0, 0); g.stroke();
  g.beginPath(); g.moveTo(2, 3); g.quadraticCurveTo(8, -1, 12, 2); g.stroke();
  g.fillStyle = 'rgba(255,236,190,0.22)'; oval(g, -2, -3.6, 5, 1.8, -0.2); g.fill();
  g.restore();
}
function artMole(g, e, time, phase) {
  oval(g, 0, 5, 13, 6.4, 0); paint(g, C.mound, 2.4);
  circle(g, -8.6, 2.4, 2.8); paint(g, C.mound, 1.4);
  circle(g, 8.6, 3.2, 2.4); paint(g, C.mound, 1.3);
  circle(g, 2, -3, 7.2); paint(g, C.mole, 2.6);
  oval(g, 9.4, -2.6, 4.4, 3.4, 0.18); paint(g, C.mole, 1.8);
  circle(g, 13, -2.8, 1.7); paint(g, C.nose, 1);
  circle(g, 4.6, -5.6, 1); g.fillStyle = C.ink; g.fill();
  g.strokeStyle = C.ink; g.lineWidth = 1.3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(8.4, 4); g.lineTo(11.6, 4.4); g.stroke();
  g.beginPath(); g.moveTo(7.8, 6); g.lineTo(11, 6.8); g.stroke();
  g.beginPath(); g.moveTo(8.8, 2); g.lineTo(12, 2.2); g.stroke();
  g.fillStyle = 'rgba(255,246,220,0.24)'; oval(g, 0.6, -6, 3, 1.4, -0.3); g.fill();
}
function artHusk(g, e, time, phase) {
  const layer = e.layer || 3;
  const R = layer === 2 ? 9.6 : layer === 1 ? 7.8 : 11.4;
  const step = Math.sin(time * 11 + phase);
  g.strokeStyle = C.ink; g.lineWidth = 1.8; g.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    const lx = i * R * 0.4;
    g.beginPath(); g.moveTo(lx, R * 0.55); g.lineTo(lx - 2 + step * 1.4, R * 0.95); g.stroke();
    g.beginPath(); g.moveTo(lx, -R * 0.55); g.lineTo(lx - 2 - step * 1.4, -R * 0.95); g.stroke();
  }
  oval(g, 0, 0, R, R * 0.74, 0); paint(g, C.husk, 2.4);
  circle(g, R * 0.8, 0, R * 0.38); paint(g, C.huskDark, 2);
  g.strokeStyle = 'rgba(43,29,20,0.68)'; g.lineWidth = 1.35; g.lineJoin = 'round';
  const cracks = 1 + layer;
  for (let i = 0; i < cracks; i++) {
    const bx = -R * 0.55 + (i * R * 0.62);
    g.beginPath();
    g.moveTo(bx, -R * 0.62);
    g.lineTo(bx + 1.8, -R * 0.18);
    g.lineTo(bx - 1.4, R * 0.16);
    g.lineTo(bx + 0.6, R * 0.6);
    g.stroke();
  }
  if (layer === 1) {
    circle(g, -R * 0.35, -R * 0.2, R * 0.26); paint(g, C.huskDark, 1.2);
    circle(g, R * 0.1, R * 0.3, R * 0.16); paint(g, C.huskDark, 1);
  }
  g.fillStyle = 'rgba(255,246,220,0.24)'; oval(g, -R * 0.3, -R * 0.36, R * 0.34, R * 0.15, -0.4); g.fill();
}
function artCaterpillar(g, e, time) {
  const segs = Math.max(0, Math.min(10, e.segments | 0));
  for (let i = segs; i >= 1; i--) {
    const sx = -i * 14, sy = Math.sin(time * 3 - i * 0.8) * 3.2;
    const r = Math.max(6.4, 10.6 - i * 0.45);
    g.strokeStyle = C.ink; g.lineWidth = 1.8; g.lineCap = 'round';
    g.beginPath(); g.moveTo(sx - 1, sy + r * 0.6); g.lineTo(sx - 3, sy + r + 3); g.stroke();
    g.beginPath(); g.moveTo(sx + 3, sy + r * 0.6); g.lineTo(sx + 1, sy + r + 3); g.stroke();
    circle(g, sx, sy, r); paint(g, i % 2 ? C.cater : C.caterLight, 2.6);
    g.fillStyle = C.caterDark; circle(g, sx - 1.8, sy - 2, 1.8); g.fill();
    g.fillStyle = 'rgba(255,246,220,0.2)'; oval(g, sx - 2.6, sy - r * 0.45, r * 0.36, r * 0.16, -0.3); g.fill();
  }
  // head
  circle(g, 0, 0, 13); paint(g, C.cater, 3.2);
  // face patch
  g.fillStyle = C.caterLight; oval(g, 3, 1, 8.6, 9, 0); g.fill();
  // brows
  g.strokeStyle = C.ink; g.lineWidth = 2.2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, -7); g.lineTo(5, -5); g.stroke();
  g.beginPath(); g.moveTo(8, -5); g.lineTo(11, -7); g.stroke();
  // eyes
  circle(g, 2.4, -3.2, 3); paint(g, C.parchment, 1.4);
  circle(g, 3.4, -3.1, 1.5); g.fillStyle = C.ink; g.fill();
  circle(g, 9, -2, 2.7); paint(g, C.parchment, 1.3);
  circle(g, 9.9, -1.9, 1.3); g.fillStyle = C.ink; g.fill();
  // mouth
  g.strokeStyle = C.ink; g.lineWidth = 1.8;
  g.beginPath(); g.moveTo(2, 5); g.quadraticCurveTo(7, 9.6, 12, 4.4); g.stroke();
  // antennae
  g.strokeStyle = C.ink; g.lineWidth = 2;
  g.beginPath(); g.moveTo(-3, -11); g.quadraticCurveTo(-6, -19, -2, -21); g.stroke();
  circle(g, -2, -22, 2.2); paint(g, C.caterLight, 1.3);
  g.beginPath(); g.moveTo(4, -12); g.quadraticCurveTo(9, -18, 12, -17); g.stroke();
  circle(g, 13, -17, 2); paint(g, C.caterLight, 1.2);
  g.fillStyle = 'rgba(255,246,220,0.25)'; oval(g, -3.4, -6.8, 4.4, 2, -0.4); g.fill();
}
function drawEnemy(g, item, tick, time) {
  const e = item.e;
  if (!e) return;
  const x = +item.x, y = +item.y;
  const flash = clamp01(item.flash);
  const phase = phaseOf(e.id, 5);
  if (e.kind === 'mole' && e.burrowed) {
    shadow(g, x, y + 3, 13, 4.4, true);
    const bob = Math.sin(time * 2.6 + phase) * 0.8;
    g.save(); g.translate(x, y + bob);
    artMoleMound(g, e, time, phase);
    if (flash > 0.02) {
      g.globalAlpha = 0.5 * flash; g.fillStyle = '#fff6e8';
      oval(g, 0, -1, 11, 6.4, 0); g.fill(); g.globalAlpha = 1;
    }
    if (e.slowUntil > tick) {
      g.globalAlpha = 0.3; g.fillStyle = C.rain;
      oval(g, 0, -1, 12, 7, 0); g.fill(); g.globalAlpha = 1;
    }
    g.restore();
    return;
  }
  const fly = !!e.flying;
  const lift = fly ? 11 : 0;
  const bob = fly ? Math.sin(time * 6 + phase) * 2.1 : e.kind === 'snail' ? 0 : Math.sin(time * 8.5 + phase) * 1.15;
  const rot = Number.isFinite(e.angle) ? e.angle : 0;
  const r = bodyRadius(e);
  // shadow, stretched along the road
  g.save();
  g.translate(x, y + (fly ? 20 : 6));
  g.rotate(rot); g.scale(1, 0.42);
  g.fillStyle = fly ? C.shadowWeak : C.shadow;
  circle(g, 0, 0, r * (e.kind === 'caterpillar' ? 1.5 : 1));
  g.fill();
  g.restore();
  g.save();
  g.translate(x, y - lift + bob);
  // spawn squash (style.md): y 0.8 -> 1.0, x 1.15 -> 1.0 over the first 120 ms, eased with overshoot
  const sk = item.spawnK == null ? 1 : clamp01(item.spawnK);
  if (sk < 1 && e.kind !== 'caterpillar') { const q = easeOutBack(sk); g.scale(1.15 - 0.15 * q, 0.8 + 0.2 * q); }
  g.rotate(rot);
  if (flash > 0) g.scale(1 + flash * 0.12, 1 - flash * 0.16);
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (e.kind === 'beetle') artBeetle(g, e, time, phase);
  else if (e.kind === 'aphid') artAphid(g, e, time, phase);
  else if (e.kind === 'snail') artSnail(g, e, time, phase);
  else if (e.kind === 'gnat') artGnat(g, e, time, phase);
  else if (e.kind === 'mole') artMole(g, e, time, phase);
  else if (e.kind === 'husk') artHusk(g, e, time, phase);
  else if (e.kind === 'caterpillar') artCaterpillar(g, e, time);
  if (flash > 0.02) {
    g.globalAlpha = 0.5 * flash; g.fillStyle = '#fff6e8';
    oval(g, e.kind === 'caterpillar' ? 1 : 0, 0, r * (e.kind === 'caterpillar' ? 0.95 : 0.9), r * 0.7, 0);
    g.fill(); g.globalAlpha = 1;
  }
  if (e.slowUntil > tick) {
    g.globalAlpha = 0.3; g.fillStyle = C.rain;
    oval(g, e.kind === 'caterpillar' ? 1 : 0, 0, r * 0.95, r * 0.72, 0);
    g.fill(); g.globalAlpha = 1;
  }
  g.restore();
}

// ---------- guards ----------
function drawGuard(g, item, tick, time) {
  const gd = item.gd;
  if (!gd) return;
  const x = +item.x, y = +item.y;
  const flash = clamp01(item.flash);
  if (!gd.alive) {
    shadow(g, x, y + 1, 8, 2.6, true);
    g.strokeStyle = C.straw; g.lineWidth = 1.6; g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      g.beginPath(); g.moveTo(x - 5 + i * 3.4, y + 1); g.lineTo(x - 7 + i * 4, y - 5 - i); g.stroke();
    }
    return;
  }
  const phase = phaseOf(gd.id, 9);
  const bob = Math.sin(time * 7 + phase) * 1.4;
  shadow(g, x, y + 2, 9, 3.2, false);
  g.save();
  g.translate(x, y + bob);
  const face = hash((gd.id | 0) * 7 + 1) > 0.5 ? 1 : -1;
  g.scale(face, 1);
  if (flash > 0) g.scale(1 + flash * 0.1, 1 - flash * 0.14);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // pitchfork / stick
  g.strokeStyle = C.ink; g.lineWidth = 4; g.beginPath(); g.moveTo(-8, 1); g.lineTo(7, -27); g.stroke();
  g.strokeStyle = C.wood; g.lineWidth = 2; g.beginPath(); g.moveTo(-8, 1); g.lineTo(7, -27); g.stroke();
  g.strokeStyle = C.ink; g.lineWidth = 1.8;
  g.beginPath(); g.moveTo(7, -27); g.lineTo(11, -30); g.stroke();
  g.beginPath(); g.moveTo(7, -27); g.lineTo(11, -26); g.stroke();
  // legs
  g.strokeStyle = C.ink; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(-3, -2); g.lineTo(-4, 3); g.stroke();
  g.beginPath(); g.moveTo(3, -2); g.lineTo(4, 3); g.stroke();
  // tunic
  g.beginPath(); g.moveTo(-8, -14); g.lineTo(8, -14); g.lineTo(6, -2); g.lineTo(-6, -2); g.closePath();
  paint(g, C.cloth, 2.6);
  line(g, -7, -8, 7, -8, C.woodDark, 2);
  // arms
  g.strokeStyle = C.straw; g.lineWidth = 3; g.beginPath(); g.moveTo(-7, -12); g.lineTo(-11, -7); g.stroke();
  g.beginPath(); g.moveTo(7, -12); g.lineTo(10, -9); g.stroke();
  // head
  circle(g, 0, -19, 5.6); paint(g, C.straw, 2.2);
  g.fillStyle = C.ink; circle(g, -1.8, -20, 0.85); g.fill(); circle(g, 1.8, -20, 0.85); g.fill();
  g.strokeStyle = C.ink; g.lineWidth = 1.1;
  g.beginPath(); g.moveTo(-1.8, -16.8); g.lineTo(1.8, -16.8); g.stroke();
  // straw hat
  oval(g, 0, -23.4, 8.6, 2.7, 0); paint(g, C.strawDark, 2);
  g.beginPath(); g.moveTo(-4.4, -24); g.lineTo(0, -31); g.lineTo(4.4, -24); g.closePath(); paint(g, C.straw, 2);
  g.fillStyle = C.cloth; rrect(g, -4.4, -25.7, 8.8, 1.9, 0.8); g.fill();
  if (flash > 0.02) {
    g.globalAlpha = 0.45 * flash; g.fillStyle = '#fff6e8';
    oval(g, 0, -11, 9, 13, 0); g.fill(); g.globalAlpha = 1;
  }
  g.restore();
}

// ---------- projectiles ----------
function projectileAngle(p, x, y) {
  const fx = Number.isFinite(p.fromX) ? p.fromX : x, fy = Number.isFinite(p.fromY) ? p.fromY : y;
  const tx = Number.isFinite(p.toX) ? p.toX : x, ty = Number.isFinite(p.toY) ? p.toY : y;
  return Math.atan2(ty - fy, tx - fx);
}
function drawProjectileGround(g, item, time) {
  const p = item.p;
  if (!p) return;
  const x = +item.x, y = +item.y;
  const ang = projectileAngle(p, x, y);
  const phase = phaseOf(p.id, 11);
  if (p.kind === 'pea') {
    shadow(g, x, y + 4, 3.4, 1.4, true);
    circle(g, x, y - 5, 4.3); paint(g, C.pea, 2);
    g.fillStyle = 'rgba(255,246,220,0.55)'; oval(g, x - 1.3, y - 6.4, 1.5, 0.8, -0.4); g.fill();
  } else if (p.kind === 'snipe') {
    shadow(g, x, y + 4, 5, 1.5, true);
    g.save(); g.translate(x, y - 5); g.rotate(ang);
    g.beginPath(); g.moveTo(11, 0); g.lineTo(4, -3); g.lineTo(-9, -2); g.lineTo(-11, 0); g.lineTo(-9, 2); g.lineTo(4, 3); g.closePath();
    paint(g, '#8fd54a', 2);
    line(g, -8, 0, 6, 0, C.leafDark, 1.2);
    g.fillStyle = 'rgba(255,246,220,0.5)'; oval(g, 4, -1, 2.4, 0.8, 0); g.fill();
    g.restore();
  } else if (p.kind === 'bolt' || p.kind === 'chain') {
    const r = p.kind === 'chain' ? 9 : 8;
    g.save(); g.translate(x, y - 6); g.rotate(ang);
    g.globalAlpha = 0.28; g.fillStyle = C.magic;
    g.beginPath(); g.moveTo(r + 3, 0); g.lineTo(0, r + 3); g.lineTo(-r - 3, 0); g.lineTo(0, -r - 3); g.closePath(); g.fill();
    g.globalAlpha = 1;
    g.beginPath(); g.moveTo(r, 0); g.lineTo(0, r * 0.7); g.lineTo(-r, 0); g.lineTo(0, -r * 0.7); g.closePath();
    paint(g, C.magic, 2);
    g.beginPath(); g.moveTo(r * 0.45, 0); g.lineTo(0, r * 0.32); g.lineTo(-r * 0.45, 0); g.lineTo(0, -r * 0.32); g.closePath();
    g.fillStyle = '#f6e7c1'; g.fill();
    if (p.kind === 'chain') {
      g.globalAlpha = 0.55;
      for (let i = 0; i < 2; i++) {
        const bx = -12 - i * 7;
        g.beginPath(); g.moveTo(bx + 3, 0); g.lineTo(bx, 3); g.lineTo(bx - 3, 0); g.lineTo(bx, -3); g.closePath(); g.fillStyle = C.magic; g.fill();
      }
      g.globalAlpha = 1;
    }
    g.restore();
  } else if (p.kind === 'crow') {
    crowFlying(g, x, y, time, phase, 1);
  }
}
function drawProjectileArc(g, item) {
  const p = item.p;
  if (!p) return;
  const x = +item.x, y = +item.y;
  const k = clamp01(item.k);
  const h = Math.sin(k * Math.PI) * 60;
  shadow(g, x, y, p.kind === 'shell' ? 6 : 3.6, p.kind === 'shell' ? 2.4 : 1.6, true);
  if (p.kind === 'shell') {
    g.save(); g.translate(x, y - h); g.rotate(k * 7);
    oval(g, 0, 0, 7.2, 6.2, 0); paint(g, C.pumpkin, 2.4);
    g.strokeStyle = C.pumpkinDark; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-2.4, -4.6); g.quadraticCurveTo(-0.6, 0, -2.4, 4.6); g.stroke();
    g.beginPath(); g.moveTo(2.4, -4.6); g.quadraticCurveTo(0.6, 0, 2.4, 4.6); g.stroke();
    rrect(g, -1.2, -7.6, 2.4, 3, 0.8); paint(g, C.leaf, 1);
    g.restore();
  } else if (p.kind === 'seed') {
    for (let i = 0; i < 3; i++) {
      const ox = (i - 1) * 6 + (hash(p.id + i) - 0.5) * 3;
      const oy = -h + (i === 1 ? -3 : 2) - (i === 0 ? 1 : 0);
      g.save(); g.translate(x + ox, y + oy); g.rotate(0.6 + i * 0.5 + k * 3);
      oval(g, 0, 0, 3.6, 2.2, 0); paint(g, '#a86e34', 1.6);
      line(g, -2.2, 0, 2.2, 0, '#7a4f2c', 1);
      g.restore();
    }
  }
}

// ---------- zones, plots, flags, health ----------
function drawSyrup(g, z, time) {
  const x = +z.x, y = +z.y, r = +z.r || 50;
  g.save();
  g.fillStyle = 'rgba(217,154,43,0.72)';
  oval(g, x, y, r, r * 0.6, 0); g.fill();
  oval(g, x - r * 0.3, y + r * 0.12, r * 0.56, r * 0.36, 0.2); g.fill();
  oval(g, x + r * 0.34, y - r * 0.06, r * 0.48, r * 0.3, -0.2); g.fill();
  g.strokeStyle = 'rgba(43,29,20,0.32)'; g.lineWidth = 2;
  oval(g, x, y, r, r * 0.62, 0); g.stroke();
  g.fillStyle = 'rgba(255,236,180,0.5)';
  oval(g, x - r * 0.24, y - r * 0.12, r * 0.3, r * 0.1, -0.3); g.fill();
  const bubbles = 4;
  for (let i = 0; i < bubbles; i++) {
    const a = hash(z.id * 17 + i * 5) * TAU;
    const rr = 5 + hash(z.id * 13 + i * 3) * r * 0.6;
    const bx = x + Math.cos(a) * rr, by = y + Math.sin(a) * rr * 0.55;
    const bs = 1.4 + (Math.sin(time * 2 + i) + 1) * 1.1;
    g.strokeStyle = 'rgba(255,246,220,0.55)'; g.lineWidth = 1.2;
    circle(g, bx, by, bs); g.stroke();
  }
  g.restore();
}
function drawRain(g, z, time, tick) {
  const x = +z.x, y = +z.y, r = +z.r || 75, id = z.id | 0;
  // the cloud's last 0.4 s fades instead of cutting at the tick boundary
  const left = Number.isFinite(z.untilTick) && Number.isFinite(tick) ? (z.untilTick - tick) / 4 : 1, a = clamp01(left);
  if (a <= 0) return;
  g.save(); g.globalAlpha = a;
  // soaked ground: darker wet earth with a deeper rim, then the cool rain tint over it
  g.fillStyle = 'rgba(43,29,20,0.12)'; oval(g, x, y, r, r * 0.72, 0); g.fill();
  g.strokeStyle = 'rgba(43,29,20,0.14)'; g.lineWidth = 7; oval(g, x, y, r - 4, r * 0.72 - 3, 0); g.stroke();
  g.fillStyle = 'rgba(90,169,230,0.16)'; oval(g, x, y, r, r * 0.72, 0); g.fill();
  g.strokeStyle = 'rgba(90,169,230,0.55)'; g.lineWidth = 2; oval(g, x, y, r, r * 0.72, 0); g.stroke();
  // sheen: two long streaks of sky on the wet road, shimmering
  const sh = 0.7 + 0.3 * Math.sin(time * 3.3 + id);
  g.globalAlpha = a * sh; g.fillStyle = 'rgba(214,240,255,0.4)';
  oval(g, x - r * 0.3, y - r * 0.34, r * 0.38, r * 0.07, -0.2); g.fill();
  oval(g, x + r * 0.24, y + r * 0.14, r * 0.26, r * 0.05, -0.2); g.fill();
  // ripples where the drops land; each one moves to a new hashed spot every cycle
  g.lineWidth = 1.4; g.strokeStyle = '#d6f0ff';
  for (let i = 0; i < 7; i++) {
    const u = time * 1.7 + hash(id * 31 + i * 3), ph = u - Math.floor(u), cyc = Math.floor(u);
    const ang = hash(id * 17 + i * 11 + cyc * 7) * TAU, rr = Math.sqrt(hash(id * 13 + i * 5 + cyc * 3)) * r * 0.8, rs = 2 + ph * 8;
    g.globalAlpha = a * (1 - ph) * 0.7;
    oval(g, x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * 0.7, rs, rs * 0.45, 0); g.stroke();
  }
  const drops = 16;
  g.strokeStyle = '#bfe3ff'; g.lineWidth = 1.8; g.globalAlpha = a * 0.55;
  for (let i = 0; i < drops; i++) {
    const h1 = hash(z.id * 29 + i * 7);
    const dx = (h1 * 2 - 1) * r * 0.86;
    const travel = r * 1.3;
    const yy = y - r * 0.7 + ((hash(z.id * 7 + i * 3) * travel + time * 76) % travel);
    g.beginPath(); g.moveTo(x + dx, yy); g.lineTo(x + dx + 1.4, yy + 7); g.stroke();
  }
  g.restore();
}
function drawZone(g, z, time, tick) {
  if (!z) return;
  if (z.kind === 'syrup') drawSyrup(g, z, time);
  else if (z.kind === 'rain') drawRain(g, z, time, tick);
}
function drawPlotMark(g, p, pr, time) {
  const x = +p.x, y = +p.y;
  if (p.focus) { // keyboard focus: a marching gold dashed ring outside the hover ring
    g.save();
    g.strokeStyle = C.ink; g.lineWidth = 6; circle(g, x, y, pr + 9); g.stroke();
    g.setLineDash([9, 6]); g.lineDashOffset = -(time || 0) * 24;
    g.strokeStyle = C.gold; g.lineWidth = 3.4; circle(g, x, y, pr + 9); g.stroke();
    g.restore();
  }
  if (p.selected) {
    g.save();
    g.fillStyle = 'rgba(246,231,193,0.16)'; circle(g, x, y, pr + 4); g.fill();
    g.strokeStyle = C.ink; g.lineWidth = 5; circle(g, x, y, pr + 5); g.stroke();
    g.strokeStyle = C.gold; g.lineWidth = 3; circle(g, x, y, pr + 5); g.stroke();
    g.setLineDash([6, 7]); g.strokeStyle = 'rgba(246,231,193,0.8)'; g.lineWidth = 2;
    circle(g, x, y, pr + 11); g.stroke(); g.setLineDash([]);
    g.restore();
  }
  if (p.hover && !p.selected) {
    g.save();
    g.fillStyle = 'rgba(246,231,193,0.1)'; circle(g, x, y, pr + 3); g.fill();
    g.strokeStyle = C.ink; g.lineWidth = 4; circle(g, x, y, pr + 4); g.stroke();
    g.strokeStyle = 'rgba(246,231,193,0.92)'; g.lineWidth = 2.2;
    circle(g, x, y, pr + 4); g.stroke();
    g.restore();
  }
}
function drawFlag(g, f, time) {
  const x = +f.x, y = +f.y;
  shadow(g, x, y + 2, 7, 2.6, true);
  if (f.active) {
    const pulse = (Math.sin(time * 4) + 1) * 0.5;
    g.save();
    g.strokeStyle = 'rgba(242,194,48,' + (0.5 + pulse * 0.4).toFixed(3) + ')';
    g.lineWidth = 2;
    circle(g, x, y, 12 + pulse * 4); g.stroke();
    g.restore();
  }
  line(g, x, y + 1, x, y - 26, C.ink, 4.4);
  line(g, x, y, x, y - 25, C.wood, 2);
  const wave = Math.sin(time * 6) * 2.2;
  g.beginPath();
  g.moveTo(x, y - 26);
  g.lineTo(x + 14 + wave, y - 21);
  g.lineTo(x + 2, y - 15);
  g.closePath();
  paint(g, f.active ? C.bad : C.parchment, 2);
}
function drawHpBar(g, x, y, w, frac) {
  frac = clamp01(frac);
  g.fillStyle = C.ink; rrect(g, x - 1.1, y - 1.1, w + 2.2, 7.2, 3.6); g.fill();
  g.fillStyle = C.parchment; rrect(g, x, y, w, 5, 2.5); g.fill();
  if (frac > 0.001) {
    g.fillStyle = frac > 0.55 ? C.good : frac > 0.28 ? C.gold : C.bad;
    rrect(g, x, y, Math.max(2, w * frac), 5, 2.5); g.fill();
  }
}
function drawBadge(g, type, x, y) {
  circle(g, x, y, 6); paint(g, C.parchment, 1.6);
  if (type === 'shield') {
    g.beginPath(); g.moveTo(x, y - 3.6); g.lineTo(x + 3.2, y - 2.4); g.lineTo(x + 2.6, y + 1.8); g.lineTo(x, y + 3.8); g.lineTo(x - 2.6, y + 1.8); g.lineTo(x - 3.2, y - 2.4); g.closePath();
    paint(g, C.plate, 1.1);
  } else if (type === 'wing') {
    g.fillStyle = C.rain;
    oval(g, x - 1.6, y - 0.4, 2.4, 1.2, -0.6); g.fill();
    oval(g, x + 1.6, y - 0.4, 2.4, 1.2, 0.6); g.fill();
    g.strokeStyle = 'rgba(43,29,20,0.55)'; g.lineWidth = 0.8; g.stroke();
  } else {
    g.beginPath(); g.arc(x, y + 1.6, 3.4, Math.PI, 0); g.closePath(); paint(g, C.mound, 1);
    g.fillStyle = C.ink; circle(g, x - 1.1, y + 0.4, 0.55); g.fill();
  }
}
function enemyBarY(item, e) {
  const r = bodyRadius(e);
  if (e.kind === 'mole') return item.y - (e.burrowed ? 18 : 23);
  if (e.kind === 'caterpillar') return item.y - 26;
  return item.y - (e.flying ? 11 : 0) - r - 10;
}
function drawEnemyOverlay(g, item, tick) {
  const e = item.e;
  if (!e) return;
  const x = +item.x;
  const y = enemyBarY(item, e);
  const w = e.kind === 'caterpillar' ? 48 : e.kind === 'husk' ? 20 : 18;
  if (e.hp < e.maxHp) drawHpBar(g, x - w / 2, y, w, e.maxHp > 0 ? e.hp / e.maxHp : 0);
  let badges = 0;
  if (e.armour > 0.01) badges++;
  if (e.flying) badges++;
  if (e.burrowed) badges++;
  if (!badges) return;
  let bx = x - (badges - 1) * 6.5;
  const by = y - (e.hp < e.maxHp ? 9 : 0);
  if (e.armour > 0.01) { drawBadge(g, 'shield', bx, by); bx += 13; }
  if (e.flying) { drawBadge(g, 'wing', bx, by); bx += 13; }
  if (e.burrowed) drawBadge(g, 'mound', bx, by);
}
function drawGuardOverlay(g, item) {
  const gd = item.gd;
  if (!gd || !gd.alive) return;
  if (gd.hp < gd.maxHp) drawHpBar(g, +item.x - 9, +item.y - 36, 18, gd.maxHp > 0 ? gd.hp / gd.maxHp : 0);
}

// ---------- icons ----------
function drawAbilityIcon(g, kind, s) {
  if (kind === 'downpour') {
    g.save();
    g.fillStyle = '#9fc3dd'; g.strokeStyle = C.ink; g.lineWidth = 2.4;
    circle(g, -6, -3, 6); g.fill(); g.stroke();
    circle(g, 3, -5, 7); g.fill(); g.stroke();
    circle(g, 8, -1, 4.6); g.fill(); g.stroke();
    rrect(g, -9, -2, 20, 6, 3); g.fill(); g.stroke();
    g.strokeStyle = C.rain; g.lineWidth = 2.2; g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.moveTo(-5 + i * 6, 8); g.lineTo(-7 + i * 6, 14); g.stroke();
    }
    g.restore();
    return;
  }
  if (kind === 'hands') {
    g.save();
    g.translate(0, 1);
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      g.save();
      g.translate(sgn * 7, 0);
      g.rotate(sgn * 0.16);
      g.beginPath();
      g.moveTo(-5.4, 8); g.lineTo(-5.8, -2);
      g.quadraticCurveTo(-5.8, -8.4, -1.2, -8.8);
      g.quadraticCurveTo(2.8, -9.2, 4.2, -4.6);
      g.lineTo(5.2, 2.4);
      g.quadraticCurveTo(5.8, 8, 0, 8.4);
      g.closePath();
      paint(g, C.leaf, 2.1);
      g.strokeStyle = 'rgba(43,29,20,0.4)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-2.4, -8.4); g.lineTo(-2.8, -4); g.stroke();
      g.beginPath(); g.moveTo(0.6, -8.6); g.lineTo(0.4, -4.2); g.stroke();
      g.beginPath(); g.moveTo(3.4, -7.6); g.lineTo(2.8, -4); g.stroke();
      oval(g, -sgn * 5.8, -1.6, 2.1, 3.1, sgn * 0.5); paint(g, C.leaf, 1.4);
      rrect(g, -5.8, 5.6, 11.6, 4.2, 1.8); paint(g, C.parchmentDark, 1.6);
      line(g, -5.4, 7.4, 5.4, 7.4, C.wood, 1.2);
      g.restore();
    }
    g.fillStyle = C.gold;
    g.beginPath();
    g.moveTo(0, -15); g.lineTo(1.8, -11.5); g.lineTo(5.4, -10.6); g.lineTo(2.6, -8.2); g.lineTo(3.4, -4.6); g.lineTo(0, -6.6);
    g.lineTo(-3.4, -4.6); g.lineTo(-2.6, -8.2); g.lineTo(-5.4, -10.6); g.lineTo(-1.8, -11.5); g.closePath();
    g.fill();
    g.restore();
    return;
  }
  if (kind === 'coin') {
    const r = s * 0.36;
    circle(g, 0, 0, r); paint(g, C.gold, 2.4);
    circle(g, 0, 0, r * 0.66); g.strokeStyle = C.pumpkinDark; g.lineWidth = 1.6; g.stroke();
    leaf(g, -r * 0.1, r * 0.05, -0.7, r * 0.34, r * 0.17);
    g.fillStyle = 'rgba(255,246,220,0.55)'; oval(g, -r * 0.35, -r * 0.38, r * 0.28, r * 0.12, -0.5); g.fill();
    return;
  }
  // life
  const r = s * 0.42;
  g.beginPath();
  g.moveTo(0, r * 0.82);
  g.bezierCurveTo(-r * 1.45, 0, -r * 0.62, -r * 0.98, 0, -r * 0.28);
  g.bezierCurveTo(r * 0.62, -r * 0.98, r * 1.45, 0, 0, r * 0.82);
  g.closePath();
  paint(g, C.bad, 2.4);
  g.fillStyle = 'rgba(255,246,220,0.45)'; oval(g, -r * 0.35, -r * 0.34, r * 0.32, r * 0.16, -0.5); g.fill();
}
function drawSpecEmblem(g, kind, size) {
  if (!kind) return;
  const bx = size * 0.37, by = size * 0.06;
  const r = Math.max(3.6, size * 0.155);
  g.save(); g.translate(bx, by);
  circle(g, 0, 0, r); paint(g, C.parchment, 1.5);
  g.scale(r / 5, r / 5);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (kind === 'veterans') {
    g.beginPath(); g.moveTo(0, -3.6); g.lineTo(3, -2.2); g.lineTo(2.5, 1.6); g.lineTo(0, 3.6); g.lineTo(-2.5, 1.6); g.lineTo(-3, -2.2); g.closePath();
    paint(g, C.plate, 1.1);
  } else if (kind === 'crowkeeper') {
    oval(g, -0.4, 0.8, 2.4, 1.5, 0); paint(g, C.bird, 0.9);
    circle(g, 1.3, -0.5, 1.2); paint(g, C.bird, 0.8);
    g.beginPath(); g.moveTo(2.3, -0.7); g.lineTo(3.8, -0.2); g.lineTo(2.3, 0.3); g.closePath(); paint(g, C.gold, 0.6);
    g.beginPath(); g.moveTo(-2, 0.6); g.lineTo(-3.8, -0.4); g.lineTo(-3.4, 1.2); g.closePath(); paint(g, C.bird, 0.7);
  } else if (kind === 'volley') {
    for (let i = 0; i < 3; i++) { circle(g, -2.2 + i * 2.2, i === 1 ? -1.4 : 1.4, 1.25); paint(g, C.pea, 0.8); }
  } else if (kind === 'sniper') {
    circle(g, 0, 0, 2.6); g.strokeStyle = C.ink; g.lineWidth = 0.9; g.stroke();
    line(g, -3.6, 0, 3.6, 0, C.ink, 0.9);
    line(g, 0, -3.6, 0, 3.6, C.ink, 0.9);
    circle(g, 0, 0, 0.8); g.fillStyle = C.bad; g.fill();
  } else if (kind === 'chain') {
    for (let i = 0; i < 3; i++) {
      const px = -2 + i * 2, py = i === 1 ? -1 : 1;
      g.beginPath(); g.moveTo(px, py - 1.5); g.lineTo(px + 1.5, py); g.lineTo(px, py + 1.5); g.lineTo(px - 1.5, py); g.closePath();
      paint(g, C.magic, 0.6);
    }
  } else if (kind === 'glow') {
    circle(g, 0, 0, 1.8); paint(g, C.gold, 0.8);
    g.strokeStyle = C.gold; g.lineWidth = 0.9;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78;
      g.beginPath(); g.moveTo(Math.cos(a) * 2.4, Math.sin(a) * 2.4); g.lineTo(Math.cos(a) * 3.8, Math.sin(a) * 3.8); g.stroke();
    }
  } else if (kind === 'cluster') {
    for (let i = 0; i < 3; i++) { oval(g, -1.8 + i * 2, i === 1 ? -1.5 : 1.2, 1.2, 0.8, 0.4); paint(g, '#a86e34', 0.6); }
  } else if (kind === 'sticky') {
    g.beginPath(); g.moveTo(0, -3.6); g.quadraticCurveTo(3, -0.4, 2, 2); g.quadraticCurveTo(0, 3.6, -2, 2); g.quadraticCurveTo(-3, -0.4, 0, -3.6); g.closePath();
    paint(g, '#d99a2b', 0.9);
    g.fillStyle = 'rgba(255,246,220,0.6)'; circle(g, -0.7, 0.4, 0.55); g.fill();
  }
  g.restore();
}
function drawIcon(g, kind, x, y, size) {
  size = +size || 32;
  g.save();
  g.translate(+x || 0, +y || 0);
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (TOWER_KIND[kind] || SPEC_KIND[kind]) {
    const specId = SPEC_KIND[kind] ? kind : null;
    const tk = SPEC_KIND[kind] || kind;
    g.fillStyle = C.shadowWeak;
    oval(g, 0, size * 0.36, size * 0.23, size * 0.075, 0); g.fill();
    g.save();
    g.translate(0, size * 0.36);
    const k = size / 74;
    g.scale(k, k);
    drawTowerArt(g, { kind: tk, level: specId ? 4 : 3, spec: specId, aim: 0 }, 0);
    g.restore();
    if (specId) drawSpecEmblem(g, specId, size);
  } else if (ENEMY_KIND[kind]) {
    let layer = 0, ek = kind;
    if (kind === 'husk3') { layer = 3; ek = 'husk'; }
    else if (kind === 'husk2') { layer = 2; ek = 'husk'; }
    else if (kind === 'husk1') { layer = 1; ek = 'husk'; }
    else if (kind === 'husk') layer = 3;
    const e = { kind: ek, layer, id: 97 + layer, segments: ek === 'caterpillar' ? 2 : 0, flying: ek === 'gnat', burrowed: false, angle: 0, armour: 0, slowUntil: 0 };
    g.fillStyle = C.shadowWeak;
    oval(g, 0, size * 0.26, size * (ek === 'caterpillar' ? 0.3 : 0.18), size * 0.06, 0); g.fill();
    g.translate(ek === 'caterpillar' ? size * 0.14 : 0, size * 0.06);
    const k = size / (ek === 'caterpillar' ? 38 : 28);
    g.scale(k, k);
    if (ek === 'beetle') artBeetle(g, e, 0.4, 1.2);
    else if (ek === 'aphid') artAphid(g, e, 0.4, 1.2);
    else if (ek === 'snail') artSnail(g, e, 0.4, 1.2);
    else if (ek === 'gnat') artGnat(g, e, 0.4, 1.2);
    else if (ek === 'mole') artMole(g, e, 0.4, 1.2);
    else if (ek === 'husk') artHusk(g, e, 0.4, 1.2);
    else if (ek === 'caterpillar') artCaterpillar(g, e, 0.4);
  } else if (kind === 'downpour' || kind === 'hands' || kind === 'coin' || kind === 'life') {
    const k = size / 34;
    g.scale(k, k);
    drawAbilityIcon(g, kind, 34);
  }
  g.restore();
}

// ---------- renderer ----------
export function createRenderer() {
  const CAP = 460;
  const list = { n: 0, y: new Float32Array(CAP), tag: new Uint8Array(CAP), a: new Array(CAP) };
  const order = new Array(CAP);
  const byY = (a, b) => list.y[a] - list.y[b];
  // ---------- wind: grass tufts live outside the cached background and bend every frame ----------
  // A slow gust swells from left to right across the field, plus a little per-tuft flutter. Blades are
  // batched into one path per tone, so the whole field is two strokes a frame.
  const tufts = [];
  function drawBackgroundLive(g, S) { tufts.length = 0; drawBackground(g, S, tufts); }
  function drawWind(g, t) {
    if (!tufts.length) return;
    g.lineWidth = 1.8; g.lineCap = 'round';
    for (let tone = 0; tone < 2; tone++) {
      g.strokeStyle = tone ? C.grassLight : C.grassDark; g.beginPath();
      for (let i = 0; i < tufts.length; i += 4) {
        if (tufts[i + 3] !== tone) continue;
        const x = tufts[i], y = tufts[i + 1], s = tufts[i + 2];
        const gust = 0.5 + 0.5 * Math.sin(t * 0.55 - x * 0.006);
        const sway = (0.8 + Math.sin(t * 1.9 - x * 0.021 + y * 0.013) * 0.9 + Math.sin(t * 3.3 + x * 0.05) * 0.3) * 2.2 * gust * s;
        for (let j = -1; j <= 1; j++) {
          g.moveTo(x + j * 2.1, y);
          g.quadraticCurveTo(x + j * 3.2 + sway * 0.4, y - 5.4 * s, x + j * 5.2 + sway, y - 8.4 * s + Math.abs(sway) * 0.12);
        }
      }
      g.stroke();
    }
  }

  // ---------- emissive light (drawn after the colour grade, additive) ----------
  // Flat concentric discs and ellipses only (the style has no gradients): a light pool on the ground under
  // every Moth Lantern, a layered halo round each cage, a small glow on magic shots. `strength` rises at dusk.
  function glowDiscs(g, x, y, r, a, ry) {
    g.fillStyle = C.magic; g.globalAlpha = a * 0.5; oval(g, x, y, r, r * ry, 0); g.fill();
    g.globalAlpha = a * 0.7; oval(g, x, y, r * 0.62, r * 0.62 * ry, 0); g.fill();
    g.fillStyle = C.gold; g.globalAlpha = a * 0.8; oval(g, x, y, r * 0.32, r * 0.32 * ry, 0); g.fill();
  }
  function drawLights(g, view, scene, time, strength) {
    if (!scene) return;
    const k = Number.isFinite(strength) ? strength : 0.6, t = Number.isFinite(time) ? time : 0;
    g.save(); g.globalCompositeOperation = 'lighter';
    const towers = scene.towers || [];
    for (let i = 0; i < towers.length; i++) {
      const item = towers[i], tw = item.t;
      if (!tw || tw.kind !== 'lantern') continue;
      const an = item.anim, ak = an ? clamp01(an.k) : 1;
      const on = an && an.type === 'build' ? ak : an && an.type === 'sell' ? 1 - ak : 1;
      if (on <= 0.01) continue;
      const x = +item.x, y = +item.y, lvl = tw.level || 1, glow = tw.spec === 'glow';
      const grow = lvl >= 3 ? 1.14 : lvl >= 2 ? 1.02 : 0.9, r = glow ? 9.6 : lvl >= 3 ? 8 : lvl >= 2 ? 7.2 : 6.4;
      const flick = 0.9 + 0.1 * Math.sin(t * 7.3 + x) * Math.sin(t * 2.9 + y), a = k * on * flick;
      glowDiscs(g, x, y + 4, glow ? 72 : 42 + lvl * 5, 0.07 * a, 0.5);          // pool on soil and road edge
      const hx = x, hy = y - 45 * grow;
      glowDiscs(g, hx, hy, (r + 16) * grow, 0.16 * a, 1);                       // halo round the cage
      g.fillStyle = '#fffdf0'; g.globalAlpha = 0.22 * a; circle(g, hx, hy, r * 0.75 * grow); g.fill();
      if (lvl >= 3 && !tw.spec) glowDiscs(g, x - 13 * grow, y - 38 * grow, 15 * grow, 0.13 * a, 1);
    }
    const shots = scene.projectiles || [];
    for (let i = 0; i < shots.length; i++) {
      const p = shots[i].p; if (!p || (p.kind !== 'bolt' && p.kind !== 'chain')) continue;
      glowDiscs(g, +shots[i].x, +shots[i].y - 6, 20, 0.2 * k, 1);
      glowDiscs(g, +shots[i].x, +shots[i].y + 4, 18, 0.08 * k, 0.45);        // the bolt lights the road under it
    }
    g.restore();
  }

  function add(tag, y, a) {
    if (list.n >= CAP) return;
    const i = list.n++;
    list.y[i] = y;
    list.tag[i] = tag;
    list.a[i] = a;
  }

  function drawWorld(g, view, scene, time) {
    if (!scene) return;
    const tick = (view && view.tick) | 0;
    const t = Number.isFinite(time) ? time : 0;
    g.save();
    drawWind(g, t);
    const zones = scene.zones || (view && view.zones) || [];
    for (let i = 0; i < zones.length; i++) drawZone(g, zones[i], t, tick);
    const plots = scene.plots || [];
    for (let i = 0; i < plots.length; i++) drawPlotMark(g, plots[i], (view && view.static && view.static.plotRadius) || 26, t);
    const flags = scene.flags || [];
    for (let i = 0; i < flags.length; i++) drawFlag(g, flags[i], t);

    list.n = 0;
    const towers = scene.towers || [];
    for (let i = 0; i < towers.length; i++) add(0, +towers[i].y || 0, towers[i]);
    const guards = scene.guards || [];
    for (let i = 0; i < guards.length; i++) add(1, +guards[i].y || 0, guards[i]);
    const enemies = scene.enemies || [];
    for (let i = 0; i < enemies.length; i++) add(2, +enemies[i].y || 0, enemies[i]);
    const shots = scene.projectiles || [];
    for (let i = 0; i < shots.length; i++) {
      const k = shots[i].p && shots[i].p.kind;
      if (k !== 'shell' && k !== 'seed') add(3, +shots[i].y || 0, shots[i]);
    }
    const count = list.n;
    order.length = count;
    for (let i = 0; i < count; i++) order[i] = i;
    order.sort(byY);
    for (let oi = 0; oi < count; oi++) {
      const i = order[oi];
      const tag = list.tag[i], item = list.a[i];
      if (tag === 0) drawTowerItem(g, item, t);
      else if (tag === 1) drawGuard(g, item, tick, t);
      else if (tag === 2) drawEnemy(g, item, tick, t);
      else if (tag === 3) drawProjectileGround(g, item, t);
    }
    for (let i = 0; i < shots.length; i++) {
      const k = shots[i].p && shots[i].p.kind;
      if (k === 'shell' || k === 'seed') drawProjectileArc(g, shots[i]);
    }
    for (let i = 0; i < enemies.length; i++) drawEnemyOverlay(g, enemies[i], tick);
    for (let i = 0; i < guards.length; i++) drawGuardOverlay(g, guards[i]);
    g.restore();
  }

  function drawTowerItem(g, item, time) {
    const tw = item.t;
    if (!tw) return;
    const x = +item.x, y = +item.y;
    const lvl = tw.level || 1;
    const aim = Number.isFinite(tw.aim) ? tw.aim : 0;
    let sx = 1, sy = 1, dy = 0, alpha = 1;
    const anim = item.anim;
    if (anim) {
      const k = clamp01(anim.k);
      if (anim.type === 'build') {
        const e = easeOutBack(k);
        sy = Math.max(0.08, e);
        sx = 1 + (1 - e) * 0.24;
        dy = (1 - Math.min(1, e)) * 5;
      } else if (anim.type === 'upgrade') {
        const q = Math.sin(Math.PI * k);
        sy = 1 + 0.18 * q; sx = 1 - 0.09 * q;
      } else if (anim.type === 'specialize') {
        const q = Math.sin(Math.PI * k);
        sy = 1 + 0.22 * q; sx = 1 - 0.11 * q;
      } else if (anim.type === 'sell') {
        const e = k * k;
        sx = 1 - 0.88 * e; sy = 1 - 0.92 * e;
        dy = e * 7;
        alpha = 1 - 0.9 * e;
      }
    }
    const fire = clamp01(item.fireK);
    if (fire > 0) {
      sx *= 1 - 0.11 * fire;
      sy *= 1 + 0.11 * fire;
    }
    const recX = -Math.cos(aim) * 3.2 * fire;
    const recY = -Math.sin(aim) * 3.2 * fire;
    g.save();
    if (alpha < 1) g.globalAlpha *= alpha;
    g.fillStyle = C.shadow;
    oval(g, x + recX, y + 5, 15 + lvl * 1.4, 5.2, 0); g.fill();
    g.translate(x + recX, y + dy + recY);
    g.scale(sx, sy);
    drawTowerArt(g, tw, time);
    g.restore();

    if (anim) {
      const k = clamp01(anim.k);
      if (anim.type === 'build' && k < 1) {
        g.save();
        g.globalAlpha = (1 - k) * 0.5;
        g.strokeStyle = C.rim; g.lineWidth = 2;
        oval(g, x, y + 1, 12 + k * 18, 4 + k * 4, 0); g.stroke();
        g.restore();
      } else if ((anim.type === 'upgrade' || anim.type === 'specialize') && k < 1) {
        const q = Math.sin(Math.PI * k);
        g.save();
        g.strokeStyle = anim.type === 'specialize' ? C.gold : C.parchment;
        g.globalAlpha = (1 - k) * 0.8; g.lineWidth = 2.5;
        circle(g, x, y - 18, 12 + k * 24); g.stroke();
        if (anim.type === 'specialize') {
          g.fillStyle = C.gold;
          for (let i = 0; i < 7; i++) {
            const a = hash(i * 13 + (x | 0)) * TAU;
            const rr = 14 + k * 30;
            const px = x + Math.cos(a) * rr, py = y - 16 + Math.sin(a) * rr * 0.7;
            g.beginPath(); g.moveTo(px, py - 3); g.lineTo(px + 2.4, py); g.lineTo(px, py + 3); g.lineTo(px - 2.4, py); g.closePath();
            g.globalAlpha = (1 - k) * 0.95; g.fill();
          }
        }
        g.restore();
      } else if (anim.type === 'sell' && k < 1) {
        g.save();
        g.globalAlpha = (1 - k) * 0.6;
        g.strokeStyle = C.rim; g.lineWidth = 2;
        oval(g, x, y + 1, 10 + k * 14, 3 + k * 3, 0); g.stroke();
        g.restore();
      }
    }
  }

  return { drawBackground: drawBackgroundLive, drawWorld, drawLights, drawIcon };
}
