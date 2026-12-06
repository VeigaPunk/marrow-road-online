// Marrow Road — headless browser smoke (dev-only; the game never loads this file).
// Serves the game directory, drives /usr/bin/chromium through Playwright and checks real sessions:
//   desktop  960x540  pointer first session: build through the radial menu, self-tests, reach the result screen
//   keyboard 960x540  keyboard-only session: plot focus, menu, build, wave call, cast with the cursor, 2x hold
//                     on a first pest card, first-run coach steps, screen-reader announcements, dusk + boss
//                     frames, hitstop on the boss's arrival (replayed tick by tick up to the final wave, since
//                     the tick it starts on differs with the client's random seed), result screen
//   phone    390x844  pointer session on a portrait phone: rotate hint, self-tests, result screen
//   touch    844x390  touch-only session on a landscape phone: build, upgrade and sell with the tap-twice ring,
//                     start wave 1, both abilities, Cancel, rally flag drag, 2x speed, pause, mute, no key caps
//   reduced  960x540  prefers-reduced-motion: shake reported off, pause-panel switch disabled
//   nocanvas 960x540  2D context unavailable: the loader explains instead of throwing
//   app      390x844 and 1280x800  the site's Android download page (app/): download link, no overflow
// Every session also checks 0 console errors and 0 failed requests (workspace /motion-api/ assets excepted).
//
//   node design/harness/browser-smoke.mjs [--port 4304] [--base /marrow-road-online/] [--url URL] [--out DIR] [--only name,name]
// --base serves the game under that path, the way GitHub Pages does; --url tests an already published site instead
// of serving this folder (for example https://veigapunk.github.io/marrow-road-online/).
// Playwright resolves from fnm's global node_modules (npm -g playwright). Exit 0 only when every check passes.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = +arg('--port', 4304), OUT = path.resolve(arg('--out', path.join(ROOT, '.smoke'))), ONLY = arg('--only', '').split(',').filter(Boolean);
const BASE = ('/' + arg('--base', '/') + '/').replace(/\/+/g, '/'), URL_ARG = arg('--url', '');
const SITE = URL_ARG ? URL_ARG.replace(/\/?$/, '/') : `http://127.0.0.1:${PORT}${BASE}`;
fs.mkdirSync(OUT, { recursive: true });

const req = createRequire(path.join(process.env.NPM_GLOBAL || path.join(process.env.HOME, '.local/share/fnm/aliases/default/lib/node_modules'), 'x.js'));
const { chromium } = req('playwright');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
// Serves ROOT under BASE only, so an absolute /... URL in the game shows up as a failed request.
const server = URL_ARG ? null : http.createServer((q, r) => {
  const url = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  let p = url.startsWith(BASE) ? path.join(ROOT, url.slice(BASE.length)) : null;
  if (p && fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!p || !p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(p).pipe(r);
});
if (server) await new Promise(ok => server.listen(PORT, '127.0.0.1', ok));
console.log(`site: ${SITE}`);

const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + detail : ''}`); };
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });

async function open(label, viewport, { reducedMotion = false, query = '', init = null, touch = false, page: pagePath = '' } = {}) {
  console.log(`\n== ${label} ${viewport.width}x${viewport.height}${reducedMotion ? ' reduced-motion' : ''}${touch ? ' touch' : ''}${query}`);
  const page = await browser.newPage({ viewport, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch, reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  const errors = [], failed = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('requestfailed', q => { if (!q.url().includes('/motion-api/')) failed.push(q.url()); });
  page.on('response', s => { if (s.status() >= 400 && !s.url().includes('/motion-api/')) failed.push(`${s.status()} ${s.url()}`); });
  if (init) await page.addInitScript(init);
  await page.goto(`${SITE}${pagePath}${query}`);
  const t = {
    page, errors, failed,
    shot: (name, clip) => page.screenshot({ path: path.join(OUT, `${label}-${name}.png`), ...(clip ? { clip } : {}) }),
    st: () => page.evaluate(() => window.__omGame.getState()),
    wait: (fn, arg, ms = 15000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false),
    sr: () => page.evaluate(() => document.getElementById('sr')?.textContent ?? ''),
    async title() { await page.waitForFunction(() => window.__omGame?.getState().screen === 'title', null, { timeout: 15000 }); await page.waitForTimeout(300); },
    async geo() {
      return page.evaluate(async () => {
        const L = await import('./logic.js'), UI = await import('./src/ui.js');
        const c = { tick: 0, now: 0, random: () => 0.5 }, s = L.setup(c, ['player-1']), v = L.viewFor(s, s.selfId, c);
        const r = document.getElementById('game').getBoundingClientRect();
        return { plots: v.static.plots, road: v.static.road, rallyRange: v.static.rallyRange, layout: UI.LAYOUT, rect: { x: r.left, y: r.top, w: r.width, h: r.height }, menuR: UI.LAYOUT.menuR, centers: v.static.plots.map((_, i) => UI.menuCenter(v.static, i)) };
      });
    },
    async finish() {
      const self = await page.evaluate(() => window.__omGame.runSelfTests());
      const bad = Object.entries(self).filter(([, v]) => !v.pass).map(([k, v]) => `${k}: ${v.detail}`);
      check(`${label}: runSelfTests (${Object.keys(self).length})`, bad.length === 0, bad.join('; ') || self.stageFixed?.detail);
      await page.evaluate(() => window.__omGame.sendAction({ type: 'replay', toTick: 9999 }));
      const ok = await t.wait(() => window.__omGame.getState().screen === 'result');
      const end = await t.st();
      check(`${label}: reaches result screen`, ok, `screen ${end.screen}, phase ${end.phase}`);
      await page.waitForTimeout(1200); await t.shot('result');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight);
      check(`${label}: no page overflow`, !overflow);
    },
    async close() {
      check(`${label}: 0 console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
      check(`${label}: 0 failed requests`, failed.length === 0, failed.slice(0, 3).join(' | '));
      await page.close();
    },
  };
  return t;
}
const at = (geo, x, y) => ({ x: geo.rect.x + x / 960 * geo.rect.w, y: geo.rect.y + y / 540 * geo.rect.h });
async function click(t, geo, x, y) { const p = at(geo, x, y); await t.page.mouse.move(p.x, p.y); await t.page.mouse.click(p.x, p.y); await t.page.waitForTimeout(60); }

// ---------- pointer first session (desktop and phone) ----------
async function pointerSession(label, viewport) {
  const t = await open(label, viewport); await t.title(); await t.shot('title');
  const geo = await t.geo();
  await t.page.click('#how-open'); await t.page.waitForTimeout(300); await t.shot('how'); await t.page.click('#how-back');
  await t.page.click('#start');
  await t.wait(() => window.__omGame.getState().screen === 'game');
  await t.page.waitForTimeout(500); await t.shot('start');
  const s0 = await t.st();
  check(`${label}: first-run coach shows the build step`, s0.ui.coach === 'build', `coach ${s0.ui.coach}`);
  await click(t, geo, geo.plots[0].x, geo.plots[0].y);
  check(`${label}: click opens plot menu`, (await t.st()).ui.menuPlot === 0);
  const c0 = geo.centers[0]; await click(t, geo, c0.x + geo.menuR, c0.y);
  const s1 = await t.st();
  check(`${label}: pointer build`, s1.towers[0]?.kind === 'pea', JSON.stringify(s1.towers[0]?.kind));
  await t.page.waitForTimeout(200);
  check(`${label}: coach advances to the wave step after the build`, (await t.st()).ui.coach === 'wave', `coach ${(await t.st()).ui.coach}`);
  if (label === 'phone') {
    const hint = await t.page.evaluate(() => { const e = document.getElementById('rotate-hint'); const r = e.getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect(); return { display: getComputedStyle(e).display, bottom: r.bottom, stageTop: s.top }; });
    check(`${label}: rotate hint shows above the stage`, hint.display !== 'none' && hint.bottom <= hint.stageTop, JSON.stringify(hint));
    const mute = await t.page.evaluate(() => { const r = document.getElementById('mute').getBoundingClientRect(); return { w: r.width, h: r.height }; });
    check(`${label}: mute button stays a usable size`, mute.w >= 24 && mute.h >= 22, JSON.stringify(mute));
  }
  await t.page.keyboard.press('KeyN'); await t.page.waitForTimeout(1500); await t.shot('wave1');
  await t.finish();
  if (label === 'desktop') console.log('stats', JSON.stringify(await t.page.evaluate(() => window.__omGame.getStats())));
  await t.close();
}

// ---------- keyboard-only session ----------
// While window.__oneStep is set, the frame timestamps the game sees advance by at most 16 ms, so its fixed 60 Hz
// loop runs at most one step per frame however late a frame is. The hitstop check needs that: the hold is five
// steps long, and a frame that runs 100 ms late would start and finish it between two looks at the state.
const oneStepFrames = () => {
  const raf = window.requestAnimationFrame.bind(window); let real = null, virt = 0;
  window.requestAnimationFrame = cb => raf(t => { virt = real == null ? t : virt + (window.__oneStep ? Math.min(t - real, 16) : t - real); real = t; cb(virt); });
};
async function keyboardSession() {
  const label = 'keyboard', t = await open(label, { width: 960, height: 540 }, { query: '?perf', init: oneStepFrames }); await t.title();
  const k = key => t.page.keyboard.press(key);
  const focused = await t.page.evaluate(() => document.activeElement?.id);
  check(`${label}: Play has focus on the title`, focused === 'start', `focus ${focused}`);
  await k('Enter');
  await t.wait(() => window.__omGame.getState().screen === 'game');
  await t.page.waitForTimeout(400);
  let s = await t.st();
  check(`${label}: Enter on Play starts in keyboard mode with a focused plot`, s.ui.keyboard && s.ui.focusPlot >= 0, `focus ${s.ui.focusPlot}`);
  const first = s.ui.focusPlot;
  await k('ArrowRight'); await t.page.waitForTimeout(100); s = await t.st();
  check(`${label}: ArrowRight moves plot focus`, s.ui.focusPlot >= 0 && s.ui.focusPlot !== first, `${first} -> ${s.ui.focusPlot}`);
  await k('ArrowLeft'); await t.page.waitForTimeout(100); s = await t.st();
  check(`${label}: ArrowLeft returns to the first plot`, s.ui.focusPlot === first, `-> ${s.ui.focusPlot}`);
  check(`${label}: focus is announced`, /Plot \d+, empty/.test(await t.sr()), await t.sr());
  await t.shot('focus');
  await k('Enter'); await t.page.waitForTimeout(250); s = await t.st();
  check(`${label}: Enter opens the ring with an item focused`, s.ui.menuPlot === first && !!s.ui.hoverItem, `menu ${s.ui.menuPlot} item ${s.ui.hoverItem}`);
  await k('ArrowRight'); await t.page.waitForTimeout(100); s = await t.st();
  check(`${label}: ArrowRight picks the item on the right (Pea Slingers)`, s.ui.hoverItem === 'build:pea', s.ui.hoverItem);
  check(`${label}: item announced with its price`, /Build Pea Slingers, \d+ coins/.test(await t.sr()), await t.sr());
  await t.shot('menu');
  await k('Enter'); await t.page.waitForTimeout(250); s = await t.st();
  check(`${label}: Enter builds`, s.towers[first]?.kind === 'pea' && s.ui.menuPlot === -1, JSON.stringify(s.towers[first]?.kind));
  check(`${label}: coach moves on to the wave step`, s.ui.coach === 'wave', s.ui.coach);
  await t.page.waitForTimeout(200); await t.shot('coach-wave');
  const box = await t.page.evaluate(() => document.getElementById('game').getBoundingClientRect());
  await t.page.mouse.move(box.x + 500, box.y + 300); await t.page.mouse.move(box.x + 520, box.y + 310); await t.page.waitForTimeout(60);
  check(`${label}: a real mouse move hands control back to the pointer`, !(await t.st()).ui.keyboard);
  await k('Tab'); await t.page.waitForTimeout(60); s = await t.st();
  check(`${label}: Tab takes it back for the keyboard`, s.ui.keyboard && s.ui.focusPlot >= 0, `focus ${s.ui.focusPlot}`);
  await k('KeyN'); await t.page.waitForTimeout(200); s = await t.st();
  check(`${label}: N starts wave 1 and the coach steps past it`, s.wave === 1 && s.ui.coach !== 'wave', `wave ${s.wave} coach ${s.ui.coach}`);
  await k('KeyF'); await t.page.waitForTimeout(100);
  const held = await t.wait(() => { const s = window.__omGame.getState(); return s.ui.intro === 'beetle' && s.ui.held && s.speed === 2; }, null, 8000);
  check(`${label}: a first-ever pest card holds 2x at 1x while it is up`, held);
  await t.page.waitForTimeout(500); await t.shot('intro-held');
  await k('Digit1'); await t.page.waitForTimeout(100); s = await t.st();
  check(`${label}: 1 starts targeting with a keyboard cursor on the road`, s.ui.mode === 'target' && !!s.ui.cursor, JSON.stringify(s.ui.cursor));
  const cx = s.ui.cursor?.x;
  await k('ArrowRight'); await t.page.waitForTimeout(60); s = await t.st();
  check(`${label}: arrows move the cursor`, s.ui.cursor?.x === cx + 10, `${cx} -> ${s.ui.cursor?.x}`);
  await k('ArrowLeft'); await t.page.waitForTimeout(60);
  await t.shot('target');
  await k('Enter'); await t.page.waitForTimeout(120); s = await t.st();
  check(`${label}: Enter casts Downpour`, s.ui.mode === 'idle' && s.zones.some(z => z.kind === 'rain'), `mode ${s.ui.mode} zones ${s.zones.map(z => z.kind)}`);
  await t.page.waitForTimeout(350); await t.shot('rain');
  await t.page.waitForTimeout(1800); await t.shot('rain-wet');
  const sg = await t.page.evaluate(() => document.getElementById('game').getBoundingClientRect());
  for (let i = 0; i < 3; i++) { await t.shot(`wind-${i}`, { x: sg.x + 560, y: sg.y + 330, width: 220, height: 120 }); await t.page.waitForTimeout(600); }
  // dusk: from the husk wave the field cools and the lanterns glow
  await t.page.evaluate(() => window.__omGame.sendAction({ type: 'replay', fresh: true, toTick: 4330 }));
  await t.page.waitForTimeout(2600); await t.shot('dusk');
  // boss: arrival triggers hitstop (presentation only); then the rose grade. The client seeds the rules from
  // Math.random, so the final wave starts on a different tick each run (about 5800 to 6800): replay the reference
  // defence one tick at a time up to that tick, then let the game run. The boss walks in 15 ticks later. A seed
  // whose reference defence falls before the final wave gets a fresh game.
  let boss = null;
  for (let tries = 0; tries < 3 && !boss?.ok; tries++) boss = await t.page.evaluate(() => {
    const G = window.__omGame; G.sendAction({ type: 'replay', fresh: true, toTick: 5000 }); G.sendAction({ type: 'speed', value: 1 });
    for (;;) {
      const s = G.getState();
      if (s.result || s.wave >= s.waveCount) return { ok: !s.result && !s.enemies.some(e => e.kind === 'caterpillar'), wave: s.wave, tick: s.tick };
      G.sendAction({ type: 'replay', toTick: s.tick + 1 });
    }
  });
  check(`${label}: the replay stops as the final wave starts, the boss still to come`, boss.ok, JSON.stringify(boss));
  await t.page.evaluate(() => { window.__oneStep = true; });
  // only the arrival counts: the boss is on the road with every segment, so no shed or chain hitstop can stand in
  const stopped = await t.wait(() => { const s = window.__omGame.getState(); return s.ui.hitstop && s.enemies.some(e => e.kind === 'caterpillar' && e.segments === 10); }, null, 30000);
  const arrived = await t.st();
  check(`${label}: boss arrival triggers hitstop`, stopped, `final wave from tick ${boss.tick}, hitstop seen at tick ${arrived.tick}`);
  const frozen = await t.page.evaluate(async () => { const a = window.__omGame.getState(); await new Promise(r => setTimeout(r, 30)); const b = window.__omGame.getState(); return { a: a.tick, b: b.tick, still: b.ui.hitstop }; });
  check(`${label}: logic ticks hold during hitstop`, !frozen.still || frozen.a === frozen.b, JSON.stringify(frozen));
  await t.page.evaluate(() => { window.__oneStep = false; });
  await t.page.waitForTimeout(2500); await t.shot('boss');
  console.log('stats', JSON.stringify(await t.page.evaluate(() => window.__omGame.getStats())));
  await t.finish();
  await t.page.keyboard.press('Enter'); // result screen: Enter (on the focused Play again button) restarts
  const again = await t.wait(() => window.__omGame.getState().screen === 'game', null, 4000);
  check(`${label}: Enter on the result screen plays again`, again);
  await t.close();
}

// ---------- reduced motion ----------
async function reducedSession() {
  const label = 'reduced', t = await open(label, { width: 960, height: 540 }, { reducedMotion: true }); await t.title();
  await t.page.click('#start'); await t.wait(() => window.__omGame.getState().screen === 'game');
  const s = await t.st();
  check(`${label}: reduced motion detected, shake off`, s.ui.reducedMotion && !s.ui.shake, JSON.stringify({ r: s.ui.reducedMotion, shake: s.ui.shake }));
  await t.wait(() => !!window.__omGame.getState().ui.coachClose, null, 3000);
  const cc = (await t.st()).ui.coachClose, geo = await t.geo();
  if (cc) await click(t, geo, cc.x, cc.y);
  const skipped = await t.page.evaluate(() => ({ coach: window.__omGame.getState().ui.coach, saved: localStorage.getItem('arcade.marrow-road.coach') }));
  check(`${label}: the coach close button hides tips for good`, !!cc && skipped.coach === null && skipped.saved === '"done"', JSON.stringify(skipped));
  await t.page.keyboard.press('Space'); await t.page.waitForTimeout(300);
  const btn = await t.page.evaluate(() => { const b = document.getElementById('opt-shake'); return { text: b.textContent, disabled: b.disabled, focus: document.activeElement?.id }; });
  check(`${label}: pause panel shows shake off and locked`, btn.text.endsWith('off') && btn.disabled, JSON.stringify(btn));
  check(`${label}: pausing moves focus to Resume`, btn.focus === 'resume', btn.focus);
  await t.shot('paused');
  await t.page.keyboard.press('Escape');
  await t.finish(); await t.close();
}

// ---------- no 2D canvas ----------
async function noCanvasSession() {
  const label = 'nocanvas';
  const init = () => { const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (...a) { return this.id === 'game' ? null : gc.apply(this, a); }; };
  const t = await open(label, { width: 960, height: 540 }, { init });
  await t.page.waitForTimeout(800);
  const msg = await t.page.evaluate(() => ({ text: document.getElementById('loader-tip').textContent, shown: !document.getElementById('loader').hidden }));
  check(`${label}: loader explains the missing canvas`, msg.shown && /could not open a drawing canvas/.test(msg.text), msg.text);
  await t.shot('loader');
  await t.close();
}

// ---------- touch-only session (landscape phone) ----------
async function touchSession() {
  const label = 'touch', t = await open(label, { width: 844, height: 390 }, { touch: true }); await t.title();
  const link = await t.page.evaluate(() => { const a = document.getElementById('app-link'), r = a.getBoundingClientRect(); return { shown: !a.hidden && r.width > 0, href: a.getAttribute('href'), h: Math.round(r.height) }; });
  check(`${label}: title shows the Android app link`, link.shown && link.href === 'app/', JSON.stringify(link));
  await t.shot('title');
  await t.page.tap('#how-open'); await t.page.waitForTimeout(300);
  const how = await t.page.evaluate(() => document.getElementById('how-list').textContent);
  check(`${label}: How to Play names touch controls, not keys`, /Tap/.test(how) && !/Press|Tab |Esc|Click/.test(how), how.slice(0, 70));
  await t.shot('how'); await t.page.tap('#how-play');
  await t.wait(() => window.__omGame.getState().screen === 'game'); await t.page.waitForTimeout(400);
  const geo = await t.geo(), L = geo.layout, R = geo.menuR, c0 = geo.centers[0], c1 = geo.centers[1];
  const tap = async (x, y) => { const p = at(geo, x, y); await t.page.touchscreen.tap(p.x, p.y); await t.page.waitForTimeout(90); };
  const mid = b => [b.x + b.w / 2, b.y + b.h / 2];
  let s = await t.st();
  check(`${label}: coach shows the build step`, s.ui.coach === 'build', `coach ${s.ui.coach}`);
  await t.shot('start');
  await tap(geo.plots[0].x, geo.plots[0].y);
  check(`${label}: tap opens the plot ring`, (await t.st()).ui.menuPlot === 0);
  await tap(c0.x + R, c0.y);
  s = await t.st();
  check(`${label}: first tap on a ring item picks it, nothing bought`, !s.towers[0] && s.ui.hoverItem === 'build:pea', JSON.stringify({ t: s.towers[0], item: s.ui.hoverItem }));
  await t.shot('ring-picked');
  await tap(c0.x + R, c0.y);
  s = await t.st();
  check(`${label}: second tap builds`, s.towers[0]?.kind === 'pea', JSON.stringify(s.towers[0]?.kind));
  await tap(geo.plots[0].x, geo.plots[0].y); await tap(c0.x, c0.y - R); await tap(c0.x, c0.y - R);
  s = await t.st();
  check(`${label}: upgrade by touch`, s.towers[0]?.level === 2, `level ${s.towers[0]?.level}`);
  await tap(geo.plots[1].x, geo.plots[1].y); await tap(c1.x, c1.y - R); await tap(c1.x, c1.y - R);
  s = await t.st();
  check(`${label}: scarecrow built by touch`, s.towers[1]?.kind === 'scarecrow', JSON.stringify(s.towers[1]?.kind));
  // rally flag: drag it with one finger to a road point in reach of its plot
  const flag = s.towers[1].rally, home = geo.plots[1];
  let dest = null;
  for (let i = 1; i < geo.road.length && !dest; i++) {
    const [ax, ay] = geo.road[i - 1], [bx, by] = geo.road[i];
    for (let k = 0; k <= 20; k++) {
      const x = ax + (bx - ax) * k / 20, y = ay + (by - ay) * k / 20;
      if (Math.hypot(x - home.x, y - home.y) < geo.rallyRange - 6 && Math.hypot(x - flag.x, y - flag.y) > 20 && y > 60 && y < 470) { dest = { x: Math.round(x), y: Math.round(y) }; break; }
    }
  }
  const cdp = await t.page.context().newCDPSession(t.page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  const from = { x: flag.x + 5, y: flag.y - 18 };
  await touch('touchStart', at(geo, from.x, from.y));
  for (let k = 1; k <= 8; k++) { await touch('touchMove', at(geo, from.x + (dest.x - from.x) * k / 8, from.y + (dest.y - from.y) * k / 8)); await t.page.waitForTimeout(16); }
  await touch('touchEnd'); await t.page.waitForTimeout(120);
  s = await t.st();
  const moved = s.towers[1].rally;
  check(`${label}: rally flag dragged by touch`, Math.hypot(moved.x - dest.x, moved.y - dest.y) < 6, JSON.stringify({ from: flag, dest, now: moved }));
  await tap(geo.plots[1].x, geo.plots[1].y); await tap(c1.x - R, c1.y);
  s = await t.st();
  check(`${label}: Move guards item enters flag placing in one tap`, s.ui.mode === 'rallyPick', s.ui.mode);
  await t.shot('rally-pick');
  await tap(...mid(L.cancel));
  check(`${label}: Cancel leaves flag placing`, (await t.st()).ui.mode === 'idle');
  await tap(...mid(L.next)); await t.page.waitForTimeout(200);
  s = await t.st();
  check(`${label}: Start wave 1 by touch`, s.wave === 1, `wave ${s.wave}`);
  const ab = L.abilities;
  await tap(ab[0].x, ab[0].y);
  check(`${label}: Downpour button starts aiming`, (await t.st()).ui.mode === 'target');
  await t.shot('aiming');
  await tap(...mid(L.cancel));
  check(`${label}: Cancel puts the ability away`, (await t.st()).ui.mode === 'idle');
  const road = geo.road[Math.floor(geo.road.length / 2)];
  for (const a of ab) {
    const before = (await t.st()).abilities[a.id].readyTick;
    await tap(a.x, a.y); await tap(road[0], road[1]);
    s = await t.st();
    check(`${label}: cast ${a.id} by touch`, s.abilities[a.id].readyTick > before && s.ui.mode === 'idle', `readyTick ${before} -> ${s.abilities[a.id].readyTick}, mode ${s.ui.mode}`);
  }
  await t.page.waitForTimeout(400); await t.shot('opening');
  await tap(...mid(L.speed)); const sp = (await t.st()).speed; await tap(...mid(L.speed));
  check(`${label}: 2x speed toggles by touch`, sp === 2 && (await t.st()).speed === 1, `speed ${sp}`);
  await tap(...mid(L.pause));
  const pz = await t.page.evaluate(() => ({ paused: window.__omGame.getState().paused, keys: getComputedStyle(document.querySelector('#paused .keys')).display }));
  check(`${label}: pause by touch; the key list stays hidden`, pz.paused && pz.keys === 'none', JSON.stringify(pz));
  await t.shot('paused');
  await t.page.tap('#resume'); await t.page.waitForTimeout(150);
  check(`${label}: Resume by touch`, !(await t.st()).paused);
  await tap(geo.plots[0].x, geo.plots[0].y); await tap(c0.x, c0.y + R);
  const kept = !!(await t.st()).towers[0];
  await tap(c0.x, c0.y + R);
  check(`${label}: sell takes a second tap`, kept && !(await t.st()).towers[0]);
  await t.page.tap('#mute');
  check(`${label}: mute by touch`, await t.page.evaluate(() => document.getElementById('mute').getAttribute('aria-pressed') === 'true'));
  await t.finish(); await t.close();
}

// ---------- the site's Android download page ----------
const APK_URL = 'https://github.com/VeigaPunk/marrow-road-online/releases/latest/download/marrow-road.apk';
async function appSession() {
  for (const [label, viewport, touch] of [['app-phone', { width: 390, height: 844 }, true], ['app-desktop', { width: 1280, height: 800 }, false]]) {
    const t = await open(label, viewport, { touch, page: 'app/' });
    const info = await t.page.evaluate(() => ({ title: document.title, href: document.getElementById('download')?.href,
      overflow: document.documentElement.scrollWidth > innerWidth, cert: document.getElementById('cert')?.textContent.replace(/\s/g, '') ?? '' }));
    check(`${label}: download button is the latest-release APK`, info.href === APK_URL, info.href);
    check(`${label}: certificate fingerprint shown (64 hex digits)`, /^[0-9a-f]{64}$/.test(info.cert), info.cert);
    check(`${label}: no horizontal overflow`, !info.overflow);
    await t.page.screenshot({ path: path.join(OUT, `${label}.png`), fullPage: true });
    await t.page.click('a.back-link');
    check(`${label}: back link opens the game`, await t.wait(() => window.__omGame?.getState().screen === 'title'));
    await t.close();
  }
}

const want = n => !ONLY.length || ONLY.includes(n);
try {
  if (want('desktop')) await pointerSession('desktop', { width: 960, height: 540 });
  if (want('keyboard')) await keyboardSession();
  if (want('phone')) await pointerSession('phone', { width: 390, height: 844 });
  if (want('touch')) await touchSession();
  if (want('reduced')) await reducedSession();
  if (want('nocanvas')) await noCanvasSession();
  if (want('app')) await appSession();
} finally { await browser.close(); server?.close(); }
const failedN = results.filter(r => !r.pass).length;
console.log(`\nRESULT: ${failedN ? 'FAIL' : 'PASS'} (${results.length - failedN}/${results.length}); screenshots in ${OUT}`);
process.exit(failedN ? 1 : 0);
