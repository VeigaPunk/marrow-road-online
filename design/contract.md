# Marrow Road — module contract

All paths are relative to the repository root. This contract fixed the shapes every module was built to before any of them existed; a change to a shape is made here first, then in the code.

## Milestones

| # | Milestone | Done when | Modules |
| --- | --- | --- | --- |
| M1 | Rules provable in Node | `node design/harness/sim.mjs` prints reference WIN ≥ 1 life, weak LOSS in waves 8–13, idle LOSS by wave 3 (< 2 500 ticks); `selfTest()` all pass; every runtime call < 50 ms | RULES, HARNESS |
| M2 | Playable in browser | headless chromium load of `index.html?autostart` shows title → play, no console errors, all modules wired | RENDER, FX, AUDIO, CONTENT (built alongside M1, no shared files); CLIENT integrates |
| M3 | Gates green | validate, three simulate routes, playtest script, cover | REVIEW (adversarial review of the logic against this contract), TUNE (only if a route misses), CLIENT |
| M4 | Polish | polish pass, affected gates re-run, `verification.md` written | CLIENT (+ narrow follow-ups in the owning module) |

## Module map (one owner per file)

| File | Module |
| --- | --- |
| `logic.js` | RULES (tuning changes go through the same module) |
| `design/harness/sim.mjs`, `design/harness/weak-route.json`, `design/harness/README.md` | HARNESS |
| `src/render.js`, `design/harness/render-preview.html` | RENDER |
| `src/fx.js`, `design/harness/fx-preview.html` | FX |
| `src/audio.js`, `design/harness/audio-preview.html` | AUDIO |
| `src/content.js` | CONTENT |
| `index.html`, `style.css`, `client.js`, `src/ui.js`, `design/*.md`, `design/assets.csv` | CLIENT |

All browser modules are plain ES modules with relative imports only. No CDN, no npm, no build step. No module may touch the DOM except `client.js` and `src/ui.js` (RENDER/FX draw into the 2D context they are given; AUDIO only uses Web Audio).

Stage: logical 960×540, origin top-left, y down. World units = stage pixels. The client sets the transform; RENDER/FX always draw in logical pixels.

## Geometry (fixed; RULES puts it in `logic.js` static data verbatim)

- Road polyline (centerline), entry off-screen left, exit off-screen right into the fair:
  `[[-30,110],[200,110],[260,170],[260,300],[320,380],[470,390],[540,330],[540,200],[600,140],[740,140],[800,200],[800,330],[860,400],[990,400]]`
- `roadHalfWidth = 22`. Total length ≈ 1 579 px.
- 12 plots (index 0–11), plot radius 26, all ≥ 65 px from the centerline:
  `[[110,175],[330,110],[190,230],[340,280],[400,460],[440,300],[610,260],[470,170],[670,72],[690,230],[880,260],[230,400]]`
- `entry = {x: 14, y: 110}` (entry marker), `fair = {x: 920, y: 420}` (fair gate drawn around here).
- Interface-reserved stage areas (no world-critical art there): top bar `y < 36`; abilities bottom-left `x < 160, y > 470`; speed/next-wave cluster bottom-right `x > 760, y > 480`.

## logic.js exports

`meta`, `config`, `setup`, `validateAction`, `applyAction`, `isGameOver`, `viewFor`, `referenceRoute`, `weakRoute`, `summarize`, `selfTest`. No `import`/`require`, no `Math.random`, no `Date.now`, no default export. Randomness only via `ctx.random()` (and inside `selfTest`, a local seeded LCG ctx).

```js
export const meta = { minPlayers: 1, maxPlayers: 1, tickRate: 10, serverTick: true };
export const config = {
  enemyHealthScale: 1, coinIncomeScale: 1, towerCostScale: 1,
  waveCount: 15, guardRespawnSec: 10, huskFirstWave: 10,
  // …all other tuning numbers below live in this object too
};
```

Runtime semantics (mirror of the OpenGame GameRuntime): each tick `ctx.tick = n; ctx.now = n*100;` then `state = applyAction(state, null, {type:'tick'}, ctx)`; then for each route step covering tick n, `if (validateAction(state, id, action, ctx)) state = applyAction(state, id, action, ctx)`. Every call must finish in well under 50 ms.

## State shape (returned by `setup`, mutated by `applyAction`)

```js
{
  selfId: 'player-1',
  players: { 'player-1': { id, connected: true, x: 480, z: 270 } },   // playtest compatibility only
  phase: 'playing' | 'win' | 'loss', result: null | 'win' | 'loss',
  tick: 0, serial: 0,                       // serial: monotonically increasing id source
  lives: 20, coins: <start>, score: 0, stars: 0,  // stars 1–3 set on win (lives ≥18 → 3, ≥10 → 2, else 1); 0 on loss
  wave: 0,                                  // last launched wave number (0 before the first)
  waveCount: config.waveCount,
  nextWaveTick: 200 | null,                 // auto-launch tick of the next wave; null when no countdown runs
  countdownStartTick: number | null,
  pending: [{ kind, layer, atTick, wave }], // spawn queue (sorted by atTick)
  towers: [null | Tower] /* length 12, index = plot */,
  enemies: [Enemy], guards: [Guard], projectiles: [Projectile], zones: [Zone],
  abilities: { downpour: { readyTick }, hands: { readyTick } },
  seen: { beetle: true, … },                // kinds already introduced
  events: [Event],                          // cleared at the START of every tick; player actions append
  stats: { kills, leaks, coinsEarned, coinsSpent, maxAlive, maxAliveByWave: {}, chainBest: 0 }
}
Tower      = { plot, kind: 'scarecrow'|'pea'|'lantern'|'mortar', level: 1|2|3|4, spec: null|SpecId,
               spent, rally: {x,y} | null, nextFireTick, lastFireTick, aim /* radians */, builtTick }
Enemy      = { id, kind: 'beetle'|'aphid'|'snail'|'gnat'|'mole'|'husk'|'caterpillar', layer /* husk 3|2|1, else 0 */,
               hp, maxHp, d, lane, x, y, angle, speed /* px per tick, after slow */,
               flying, burrowed, armour /* 0..1 physical reduction */, slowUntil, blockedBy /* guard id|null */,
               segments /* caterpillar only: segments left */, wave }
Guard      = { id, plot /* -1 for Helping Hands */, slot /* 0..2 */, x, y, hp, maxHp, alive, respawnTick,
               engaged /* enemy id|null */, expiresTick /* Helping Hands only, else null */ }
Projectile = { id, kind: 'pea'|'snipe'|'bolt'|'chain'|'shell'|'seed'|'crow', plot, fromX, fromY, toX, toY,
               targetId /* null for shells/seeds (ground point) */, fireTick, hitTick, dmgType: 'physical'|'magic'|'splash' }
Zone       = { id, kind: 'syrup'|'rain', x, y, r, untilTick }
SpecId     = 'veterans'|'crowkeeper'|'volley'|'sniper'|'chain'|'glow'|'cluster'|'sticky'
```

Enemy position is always derived: `(x,y) = roadPoint(d) + normal(d)·lane`, `|lane| ≤ roadHalfWidth − 4` (flyers too: they follow the road). `d` is distance along the polyline from its first point. An enemy leaks when `d ≥ roadLength`.

## Player actions (`validateAction` returns boolean; `applyAction` re-validates)

| Action | Valid when | Effect |
| --- | --- | --- |
| `{type:'build', plot, tower}` | phase playing, plot empty, coins ≥ cost(L1) | tower L1, scarecrow gets 3 guards at default rally (nearest road point to plot) |
| `{type:'upgrade', plot, level}` (level 2 or 3) | tower.level === level−1, coins ≥ cost | level up |
| `{type:'specialize', plot, spec}` | tower.level === 3, spec belongs to the kind, coins ≥ spec cost | level 4 + spec |
| `{type:'sell', plot}` | tower exists | refund `floor(0.6·spent)`, guards removed |
| `{type:'rally', plot, x, y}` | scarecrow; point within `rallyRange` (110) of plot centre; distance from point to centerline ≤ roadHalfWidth + 6 | rally = nearest centerline point; living guards walk there |
| `{type:'cast', ability:'downpour'|'hands', x, y}` | tick ≥ readyTick; point on road (≤ roadHalfWidth + 6 from centerline) | see Abilities |
| `{type:'nextWave'}` | countdown running (`nextWaveTick !== null`) and wave < waveCount | launch now, bonus coins = `ceil(remainingTicks/10)` × coinIncomeScale |
| `{type:'restart'}` | result set | fresh `setup` |
| anything else (`noop`) | false | — |

## Static view data and `viewFor`

`viewFor(state)` returns `{ ...state, static: STATIC, preview, cap, countdown, tickRate: 10 }` (JSON, < 1 MiB):

```js
STATIC = {
  stage: { w: 960, h: 540 }, road, roadHalfWidth: 22, roadLength, plots: [{x,y}], plotRadius: 26,
  entry: {x,y}, fair: {x,y}, rallyRange: 110,
  towers: { <kind>: { name, dmgType, targetsAir, targetsGround,
            levels: [ {cost, range, damage, cooldownTicks, splash?, guards?, guardHp?, guardDamage?} ×3 ],
            specs: { <SpecId>: { name, cost, range, damage, cooldownTicks, blurb, …extra } ×2 } } },
  enemies: { <kind>: { name, flying, armour, burrowed, leak, bounty } },   // husk: per layer in `layers`
  abilities: { downpour: { name, radius, cooldownTicks, damage, slow, slowTicks },
               hands: { name, cooldownTicks, guards: 2, guardHp, lifeTicks } }
}
preview   = null | { wave, groups: [{ kind, count }] }    // composition of the NEXT wave to launch
cap       = current on-screen cap (20 through wave 9, 30/36/42/50/56/60 for 10–15)
countdown = null | ticks until nextWaveTick
```

Costs in `STATIC` already include `towerCostScale`. Range/radius in px, cooldowns in ticks (10 per second).

Names (CONTENT and UI use these exactly): Scarecrow Post, Pea Slingers, Moth Lantern, Pumpkin Mortar; specs Hay Veterans, Crow Keeper, Rapid Volley, Long Shot, Arc Lantern, Dim Glow, Seed Cluster, Syrup Patch; pests Beetle, Aphid Swarm, Armoured Snail, Gnat, Mole, Husk Beetle, Great Caterpillar; abilities Downpour, Helping Hands.

## Events (`state.events`, cleared at the start of each tick)

Every event: `{ id: ++serial, kind, tick, x, y, …extra }`. The client reads events after every `applyAction` call.

| kind | extra |
| --- | --- |
| `spawn` | `enemyId, enemy` (kind), `layer` |
| `intro` | `enemy` (first time a kind spawns) |
| `fire` | `plot, tower, spec, projectileId` |
| `hit` | `enemyId, dmgType, amount` |
| `kill` | `enemyId, enemy, layer, bounty, wave` |
| `crack` | `enemyId, childId, layer` (layer of the child) |
| `segment` | `childId` (boss shed a husk) |
| `surface` | `enemyId` (mole surfaced) |
| `leak` | `enemyId, enemy, lives` (lives lost) |
| `build` / `upgrade` / `specialize` / `sell` | `plot, tower, level, spec, refund` (refund on sell only) |
| `rally` | `plot` |
| `guardDown` / `guardUp` | `guardId, plot` |
| `block` | `guardId, enemyId` |
| `cast` | `ability, r` |
| `waveStart` | `wave, early, bonus` |
| `waveClear` | `wave, bonus` |
| `bossArrive` | `enemyId` |
| `win` / `loss` | `stars, score` |

## Tuning baseline (RULES starts here; HARNESS reports; only numbers move during tuning)

Economy: start coins 260; bounty × coinIncomeScale; wave-clear bonus `20 + 4·wave`. Lives 20.

Towers (L1 / L2 / L3 cost; range px; damage; cooldown ticks):
- **Scarecrow Post** 70/110/160; 3 guards; guard hp 60/90/130; guard dmg 4/6/9 per 10 ticks; rallyRange 110; respawn `guardRespawnSec`. Specs 230: *Hay Veterans* guard hp 220, dmg 14, respawn 6 s; *Crow Keeper* L3 guards + crow 12 physical every 8 ticks, range 130, hits air and ground.
- **Pea Slingers** 80/120/170; range 140/150/160; dmg 7/11/16; cd 6/6/5; physical; air yes. Specs 250: *Rapid Volley* dmg 14 cd 2 range 160; *Long Shot* dmg 70 cd 14 range 260, targets highest hp.
- **Moth Lantern** 100/150/210; range 120/125/130; dmg 20/34/50; cd 16/15/14; magic (ignores armour); air yes. Specs 280: *Arc Lantern* dmg 55, jumps to 3 more targets within 70 px at 80 % each; *Dim Glow* dmg 45 + aura slowing all pests in range 40 %.
- **Pumpkin Mortar** 120/170/240; range 150/150/160; dmg 24/38/55; splash r 45/50/55; cd 30/28/26; splash; ground only (hits burrowed). Specs 300: *Seed Cluster* + 4 seeds × 20 within r 30 of impact; *Syrup Patch* leaves a syrup zone r 50 for 40 ticks, slow 50 %, 8 dmg/s.
- Targeting default: the pest furthest along the road (`max d`) in range that the tower can hit.
- Projectile flight: pea/snipe/crow 2–3 ticks homing; bolt/chain 3 ticks homing; shell/seed 6 ticks to a ground point (lead the target by its speed).

Pests (hp before `enemyHealthScale`; speed px/s; bounty; leak):
- Beetle 40, 50, 5, 1. Aphid Swarm = 5 aphids spawned 3 ticks apart: 12, 70, 1, 1. Armoured Snail 120, 32, 12, 2, armour 0.6. Gnat 30, 75, 4, 1, flying (guards ignore). Mole 90, 45, 10, 2, burrowed until splash. Husk Beetle layers 3/2/1: hp 110/70/35, speed 40/50/62, armour 0.3/0.15/0, bounty 3 each, leak 3/2/1. Great Caterpillar 4000, 22, 150, 20, armour 0.3, 10 segments: every 10 % of max hp lost sheds one husk layer 3 at `d − 20`.
- Blocked pests hit their guard every 10 ticks: beetle 4, aphid 2, snail 8, mole 6, husk 6, caterpillar 30. A guard blocks one pest; flyers and burrowed moles pass guards.

Abilities: **Downpour** radius 75, cooldown 300 ticks, 4 pulses × 15 dmg every 5 ticks (zone `rain`, 20 ticks), slow 50 % for 40 ticks, hits everything incl. flyers, surfaces moles. **Helping Hands** 2 guards hp 120, dmg 8, life 150 ticks, cooldown 250 ticks.

Waves (groups in order; each group has its own spawn spacing, ≥ 2 s gap between groups):
1 8 beetle · 2 8 beetle, 2 aphid swarms · 3 8 beetle, 3 snail · 4 10 beetle, 3 swarms, 3 snail · 5 6 beetle, 8 gnat, 2 snail · 6 10 beetle, 10 gnat, 4 snail, 2 swarms · 7 8 beetle, 6 mole, 6 gnat · 8 10 beetle, 8 mole, 4 snail, 8 gnat · 9 12 beetle, 8 mole, 6 snail, 10 gnat, 3 swarms · 10 8 husk, 8 beetle, 6 gnat · 11 12 husk, 6 snail, 6 mole, 8 gnat · 12 16 husk, 8 mole, 10 gnat, 4 swarms · 13 20 husk, 8 snail, 10 gnat, 6 mole · 14 26 husk, 10 gnat, 8 mole, 4 swarms · 15 caterpillar, 12 husk, 10 gnat.
`huskFirstWave` < 10: from that wave to 9, every third beetle becomes a husk. > 10: husk groups before it become beetles. `waveCount` N < 15: play waves 1..N−1 then wave 15.

Wave flow: first countdown 200 ticks. After a wave's last spawn, the countdown (150 ticks) starts when the field is clear or 200 ticks after the last spawn, whichever first. Caps: the spawner waits while `alive + bossSegmentsLeft ≥ cap(highest launched wave)`. A husk crack replaces one pest with one pest, so it never breaks the cap.

## Routes

- `referenceRoute(0)`: static list of `{fromTick,toTick,action}` (≤ 1 000 steps, no simulation inside). Mixed build: scarecrows covering bends, lanterns for snails, mortars for moles, peas for gnats, upgrades, specs, rally moves, both abilities in windows over busy road points, early `nextWave` calls. Must WIN with ≥ 1 life within 10 000 ticks.
- `weakRoute()`: same shape, only `pea` builds/upgrades/specs, no abilities. Must LOSE with the final `wave` between 8 and 13.
- idle (`[]`): must LOSE with `wave ≤ 3` in < 2 500 ticks.

`summarize(state)` → `{ phase, wave, lives, coins, alive, towers, tick, kills, leaks, maxAlive }` (< 32 KiB).

`selfTest()` → `{ roadBound, blockedStops, coinsNonNegative, huskSameSpot, screenCap }`, each `{ pass, detail }`. Runs the reference route from a fresh `setup` with its own seeded ctx for the whole game, checking invariants 1–5 of `plan.md` on every tick, plus a forced scenario that kills a husk layer 3 and layer 2 directly and checks the child's `d`/`lane`. Must return in < 1.5 s in a browser.

## RENDER contract (`src/render.js`)

```js
export function createRenderer() → {
  drawBackground(g, S),         // S = view.static; grass, road (round joins, ruts, edges), decor, fair gate. Called once into an offscreen 960×540 canvas.
  drawWorld(g, view, scene, time),
  drawIcon(g, kind, x, y, size) // kind: any tower kind, spec id, enemy kind, 'husk3'|'husk2'|'husk1', 'downpour', 'hands', 'coin', 'life'
}
scene = {
  plots:   [{ i, x, y, hover, selected, occupied }],
  towers:  [{ t /* Tower */, x, y, anim: null | { type: 'build'|'upgrade'|'specialize'|'sell', k /* 0..1 */ }, fireK /* 0..1 since last fire */ }],
  enemies: [{ e /* Enemy */, x, y, flash /* 0..1 */ }],
  guards:  [{ gd /* Guard */, x, y, flash }],
  projectiles: [{ p /* Projectile */, x, y, k /* 0..1 flight */ }],
  zones:   view.zones,
  flags:   [{ plot, x, y, active /* selected or dragging */ }]
}
```
Draw order: zones → plots → flags → (towers, guards, enemies, projectiles-on-ground) sorted by y → shells/seeds (arc height `sin(k·π)·60`) → health bars and badges on top. Enemies need: walk bob, facing from `angle`, squash on `flash`, HP bar when hp < maxHp, badges (shield armour, wing flying, mound burrowed), slowed tint when `slowUntil > view.tick`, husk layers visibly different, caterpillar with `segments` visible body segments. Towers: 3 visible level steps + distinct look per spec; build anim = rise from soil with overshoot, upgrade = squash pop, sell = shrink into soil. Projectiles by damage type per `style.md`. No DOM, no audio, no `Math.random` in per-frame drawing (use hashes of ids) so frames do not flicker.

## FX contract (`src/fx.js`)

```js
export function createFx() → {
  add(kind, x, y, opts = {}),  // kinds: 'hit' {dmgType}, 'pop' {size, chain}, 'crack' {layer}, 'boom' {r}, 'seeds',
                               // 'coin' {to:{x,y}, value, onArrive}, 'build', 'upgrade', 'sell', 'leak', 'surface',
                               // 'rain' {r}, 'hands', 'dust', 'text' {text, color}, 'chain' {n}
  update(dt),                  // dt seconds (1/60 steps; client passes scaled dt at 2x)
  draw(g, layer)               // layer 'ground' (under sprites) | 'top' (over sprites)
  clear()
}
```
Pooled particles (cap 400). 'coin' flies on an eased curve to `to` and calls `onArrive(value)` once. 'text' floats and fades. 'chain' draws a bold counter label. No DOM, no audio.

## AUDIO contract (`src/audio.js`)

```js
export const SOUND_NAMES = ['ui_click','ui_hover','ui_deny','menu_open','menu_close','build','upgrade','specialize','sell',
  'fire_pea','fire_snipe','fire_lantern','fire_chain','fire_mortar','crow','guard_hit','guard_down','hit','hit_armour',
  'pop','crack','surface','leak','coin','wave_horn','wave_clear','cast_downpour','cast_hands','intro','boss','star','victory','defeat'];
export function createAudio({ context } = {}) → {
  unlock(),                // create/resume AudioContext on first gesture (or use the given context, e.g. OfflineAudioContext)
  play(name, opts = {}),   // opts: { chain: n (pop pitch rises one semitone-ish step per link, capped), volume, pan (-1..1) }
  setMuted(bool), muted,
  setMusic(level),         // 0 off, 1 base loop, 2 base + layer (wave ≥ huskFirstWave), 3 boss intensity
  setPaused(bool),         // suspend music on pause/visibility
  loadSample(name, url)    // optional override: fetch+decode; play() uses it when loaded, synth otherwise
}
```
Buses: sfx ≈ −12 dBFS, music ≈ −20 dBFS, master compressor. Rate-limit repeated sounds (≤ 1 per 40 ms per name, `hit` ≤ 6 voices). Music: look-ahead scheduler on `currentTime`, 8–16 bar warm folk loop (plucked bass, marimba/pluck melody, soft shaker); layer 2 adds a counter-melody and drum; no stacking on restart.

## CONTENT contract (`src/content.js`)

```js
export const COPY = {
  title: 'Marrow Road', tagline, play: 'Play', howToPlay: 'How to Play', back, resume, restart, menu,
  howTo: [ 5–7 short lines ],
  towers: { scarecrow|pea|lantern|mortar: { name, role, blurb } },
  specs:  { <SpecId>: { name, blurb } },
  enemies:{ beetle|aphid|snail|gnat|mole|husk|caterpillar: { name, card /* ≤ 90 chars */, tip /* ≤ 70 chars, which tower answers it */ } },
  abilities: { downpour|hands: { name, blurb } },
  hud: { lives, coins, wave, nextWave, callEarly /* with {bonus} placeholder */, speed, pause, mute },
  results: { win3, win2, win1, loss /* each a short line */ },
  tips: [ 6–10 loading/result tips ]
};
```
Plain English, original, garden-fair tone, no references to existing games.

## Module checks

- RULES: `node -e` import of `logic.js` (as ESM) runs setup + 50 noop ticks; static grep: no `Math.random`, `Date.now`, `import`, `require`; reports route outcomes via the HARNESS script once it exists (`node design/harness/sim.mjs`).
- HARNESS: `node design/harness/sim.mjs` against the current `logic.js`; prints a table; exit 0 only when all acceptance lines hold.
- RENDER / FX: `/usr/bin/chromium --headless --disable-gpu --screenshot=<module>.png --window-size=960,540 file://…/design/harness/<module>-preview.html` (preview builds a fake view matching this contract); look at the PNG.
- AUDIO: headless chromium page renders every `SOUND_NAMES` entry through an `OfflineAudioContext` and prints peak per name; all > 0.01 and < 1.0.
- CONTENT: `node -e "import('./src/content.js').then(m=>console.log(Object.keys(m.COPY)))"`.

## Milestone log (what actually ran)

| Milestone | Modules | Returned |
| --- | --- | --- |
| M1 rules in Node | RULES (logic.js), HARNESS (sim.mjs) | first pass: harness PASS locally; real simulate then rejected both routes on the 100 000-application budget → RULES shortened windows, HARNESS added the budget check; final harness PASS |
| M2 playable | RENDER, FX, AUDIO, CONTENT, CLIENT (client.js, src/ui.js, index.html, style.css) | all modules integrated; browser smoke 0 console errors |
| M3 gates | REVIEW (review of logic.js) → RULES fix pass | 8 findings (1 P0, 4 P1, 3 P2), all fixed; validate, 3 simulate routes, playtest 13/13, cover |
| M4 polish | CLIENT | intro card moved bottom + click-through, flag handle, boss bar, attract-mode title, chain labels at milestones, shake limited to brief, cover/overflow layout fix |

Tuning moved from the baseline above: start coins 340, wave-clear bonus `(88 + 16·wave) × coinIncomeScale`, Great Caterpillar hp 2800, Mole leak 1.
