# Marrow Road — plan

**Routing:** Full Track · 3C `discrete-ui` (point-and-click on a fixed battlefield) · Core loop `strategy-combo` (+ `progression-rng` waves) · Runtime `logic.js + simulate` (hybrid: rules in `logic.js`, presentation in `client.js` + `src/*.js`) · Lookup triggers: none (no named reference game).

## Genre authenticity
1. **First-glance identity** [locked]: a hand-laid winding dirt road seen from a gently tilted top-down view, 12 round build plots beside it, a top bar with lives / coins / wave, pests marching in from the left toward a harvest fair at the right.
2. **Native fun engine**: deliberate placement under a known threat — read the next-wave preview, choose which plot gets which of four roles, and set where the scarecrow guards hold the road so ranged and splash towers get free hits on blocked pests.
3. **Native outcome model**: win/loss. Win = survive wave 15 (the caterpillar boss) with at least 1 life; loss = lives reach 0. Rank = 1–3 stars by lives left.

## Pitch
Garden folk defend their harvest fair from a march of pests. Fifteen waves, four tower roles with two level-4 specialisations each, two cast abilities. The first nine waves are calm and tactical; from wave 10 husk beetles crack open into smaller beetles and the screen turns into a chain of pops.

- **Signature twist** [locked]: the husk chain. A cracked husk beetle releases the next smaller beetle at the exact road position, three layers deep, and kills within 0.4 s chain together with a pop that climbs one pitch step per link and a chain counter.
- **Peak moment**: wave 15 — the giant caterpillar crawls in and sheds segments as husk beetles while the chain counter climbs past 10 and the screen shakes.
- **Experience target**: the player feels in control because the game always shows what is coming (preview + entry marker + introduction card), why a tower is or is not hitting (badges, projectile shape/colour), and what a choice costs before committing (range ring, greyed prices).

## Hard invariants (Hard Fails, checked by `selfTest()` in `logic.js`, surfaced by `runSelfTests()`)
1. **Road-bound**: every enemy position equals `roadPoint(d) + normal·lane` with `|lane| ≤ roadHalfWidth − 4`; no enemy is ever off the road polyline band.
2. **Blocked stops and fights**: an enemy engaged by a living guard does not change `d` on that tick and deals damage to that guard.
3. **Coins never negative**: after every action and tick, `coins ≥ 0` (unaffordable actions are rejected by `validateAction`).
4. **Husk same spot**: when a husk layer `n > 1` dies, a husk of layer `n − 1` appears with the same `d` and `lane` on the same tick.
5. **On-screen caps**: alive enemies ≤ 20 through wave 9, ≤ 30/36/42/50/56/60 for waves 10–15.

## Config levers (`config` in `logic.js`)
`enemyHealthScale` (1.0), `coinIncomeScale` (1.0), `towerCostScale` (1.0), `waveCount` (15; plays table waves 1..N−1 then the boss wave), `guardRespawnSec` (10), `huskFirstWave` (10).

## Tick-rate arithmetic (simulate budget)
`simulate` caps at 10 000 ticks and 1 000 route steps; each runtime call is cut at 50 ms.
- `meta.tickRate = 10`. Road length on stage ≈ 1 550 px; a beetle at 50 px/s crosses in ≈ 31 s.
- One wave ≈ 20 s of spawning + ≈ 20 s to clear + 15 s breather ≈ 55 s; first countdown 20 s. 15 waves ≈ 20 + 15·55 = 845 s = **8 450 ticks** worst case without early calls; the reference route calls waves early and is expected near 6 500–7 500 ticks. That leaves ≥ 1 500 ticks headroom under 10 000.
- 20 Hz would need 16 900 ticks for the same game, so 10 Hz is the highest rate that fits.
- Idle: wave 1 at tick 200, waves 1–2 leak ≥ 20 lives → loss well under 2 500 ticks.
- The reference route is **a static build order** (no in-runtime simulation, so `referenceRoute()` stays far under 50 ms). Each step uses a tick window; the action repeats every tick of the window and `validateAction` rejects it until it is affordable and once it has taken effect (build on an empty plot, upgrade to an explicit level), so the route is idempotent.
- The browser runs a fixed 60 Hz step; every 6 steps at 1× (3 at 2×) it applies one logic tick and renders between ticks with interpolation. Player input is applied on the frame it arrives.

## Difficulty plan
Waves 1–4 beetles and aphid swarms (snail from 3), 5 gnats, 7 moles, 10 husk beetles, 11–14 husk mix, 15 caterpillar boss. Each type is a counter question: snails want magic, gnats want peas/lanterns, moles want splash, husks want sustained damage. Ranged-only build fails on moles and snails between waves 8 and 13 (simulated).

## Decisions and brief changes
- Scarecrow specialisations are not named in the brief; chosen: **Hay Veterans** (sturdier, harder-hitting guards, faster respawn) and **Crow Keeper** (adds a crow that pecks ground and flying pests). Reason: keeps the "two paths" rule for all four towers and gives the blocker tower an anti-air option.
- Enemy introduction cards do not pause the game (they slide in for 5 s, click to dismiss) so 2× speed flow and headless playtests are never stalled. The first time a pest type is ever introduced on a device, its card stays 8 s and 2× holds at 1× while it is up (client tempo only; logic ticks are unchanged).
- First-run coach (client only, `arcade.marrow-road.coach`): four tips that each wait for the real action (build, start a wave, upgrade, cast), shown only before the husk wave, closable for good.
- Keyboard play covers every action: Tab or arrows pick a plot, Enter opens the ring and buys, arrows aim a cursor for casts and rally flags; a polite live region announces focus, prices and wave events.
- Burrowed moles are untargetable by single-target towers and guards; any splash (mortar, Downpour) surfaces them for good.
- Chain counting lives in the client (presentation of `kill` events), starting at `huskFirstWave`.
- First build is pure code (brief [locked]); ElevenLabs is an optional second step for hero sounds only, recorded in `assets.csv`.
- The Skill's provider discovery / sign-in handoff is skipped: the user scoped media to procedural first and pre-authorised ElevenLabs only.

## Scope
Must have: everything in the brief's polish checklist. Not this time: movable hero, second map, generated key art (brief says second pass).

## Follow-up opportunities
- Add a movable hero unit with a cooldown ability.
- Add a second map with two entry roads.
- Replace the synthesized hero sounds and the tune with generated audio.
