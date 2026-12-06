# Marrow Road — verification

This file lists only checks that were run, with what they returned. Last run: 2026-12-06 (concept polish pass, below; the Android 1.0.1 finishing pass is recorded in `design/android-release-report.md`). The OpenGame gate results further down are from 2026-12-01 and have not been re-run on this pass's client; `logic.js` is byte-identical to the one they ran on.

## Concept polish pass (2026-12-06, local only)
Changed: client, `src/ui.js`, `src/render.js`, `src/fx.js`, `src/content.js` (one How to Play line), `index.html`, `style.css`. `logic.js` was not touched (same SHA-256 as before the pass).
- `node design/harness/sim.mjs`: PASS on all 7 gates, before and after the pass, with the same numbers. reference: winner player-1, tick 6638, wave 15, lives 20. weak: no winner, tick 4977, wave 9, lives 0. idle: no winner, tick 995, wave 2, lives 0. selfTest: all 5 invariants pass.
- `node --check` on every changed `.js` / `.mjs`: no errors.
- `node design/harness/browser-smoke.mjs` (new, dev-only; Playwright 1.64 driving headless `/usr/bin/chromium`, served from the game folder on port 4304): PASS 57/57. Before the pass, its first version (pointer session only, desktop and phone) passed 14/14. Sessions:
  - desktop 960x540, pointer: coach shows the build step; click opens the plot ring; build through the ring; coach moves to the wave step; How to Play screenshot; `runSelfTests()` 9/9; reference replay reaches the result screen; 0 console errors; 0 failed requests.
  - keyboard 960x540, keyboard only: Enter on the focused Play button starts with a focused plot; arrows move plot focus; Enter opens the ring with an item focused; ArrowRight picks Pea Slingers; Enter builds; every focus change lands in the live region (for example "Build Pea Slingers, 80 coins. Rapid single target."); a real mouse move hands control back and Tab takes it again; N calls wave 1; with 2x on, the first Beetle card holds the game at 1x while `speed` stays 2; 1 opens a keyboard cursor on the road, arrows move it 10 px, Enter casts Downpour; boss arrival sets hitstop and logic ticks do not advance during it; result screen; Enter on Play again restarts.
  - phone 390x844, pointer: the rotate hint sits above the stage; the corner mute button scales to 27x24 CSS px (was 14x12); build, self-tests, result screen.
  - reduced motion (`prefers-reduced-motion: reduce`): shake reported off; the pause panel's shake switch reads "off" and is disabled; pausing moves focus to Resume; the coach close button hides tips and saves `arcade.marrow-road.coach = "done"`.
  - no 2D canvas (getContext patched to return null for the stage): the loader explains it; 0 console errors.
- `stageFixed` in `runSelfTests()` now checks the stage's real CSS box (16:9, inside the window) and that the canvas backing store matches it at the current device pixel ratio. Before, it compared the canvas with itself.
- Frame cost from `getStats()` in the headless run (software raster, 960x540): world 0.33-0.43 ms, effects plus the new light pass 0.03-0.17 ms, interface 0.15-0.23 ms, logic tick 0.04-0.19 ms; frame p99 16.8 ms, 0 frames over 33 ms during the boss segment.
- Screenshots looked at (in the pass's scratch evidence folder): title, How to Play, coach on start, coach wave step, keyboard focus ring and ring menu with key hints, keyboard cast cursor, Downpour wet road and its drying patch, three wind frames, wave-11 dusk grade with lantern glow, boss grade, held-speed intro card, pause panel with key legend, phone portrait with rotate hint, no-canvas loader.

## Local Node harness (`node design/harness/sim.mjs`, which mirrors the GameRuntime)
- Result: PASS on all 7 gates (reference, weak, idle, route budget, selfTest, smoke, timing).
- reference: over, winner player-1, tick 6638, wave 15, lives 20, max alive 27; 879 steps, 29 679 scripted applications.
- weak (Pea Slingers only, no abilities): over, no winner, tick 4977, final wave 9; 20 steps, 10 351 applications.
- idle: over, no winner, tick 995, wave 2.
- Slowest single runtime call: tick 3.21 ms (limit 50 ms). The game never comes near the 50 ms cutoff.
- Rules seed sweep (a separate runner, as reported when the rules were built): reference won 80 of 80 seeds with at least 12 lives left; weak lost at wave 9 on 60 of 60 seeds.

## OpenGame gates (workspace game `6330b779-b02b-4b65-a404-e8f28d70add8`)
- `validate`: passed, 0 diagnostics. It ran after the final sync. Before this file and the cover existed it warned that both were missing.
- `simulate` with maxTicks 10000, run on the logic.js that ships (logic.js has not changed since):
  - reference: `{over: true, winners: ["player-1"], tick: 6638}`, final summary: wave 15, lives 20, kills 673, leaks 0.
  - weak (array from `design/harness/weak-route.json`): `{over: true, winners: [], tick: 4977}`, final wave 9, lives 0.
  - idle: `{over: true, winners: [], tick: 995}`, wave 2, lives 0.
- `playtest` (1 client, 30 s). The script works through the real UI:
  1. Hovers plot 7.
  2. Opens the radial menu and builds Pea Slingers.
  3. Builds a Scarecrow Post on plot 3.
  4. Upgrades the Pea Slingers to level 2 through the menu.
  5. Drags plot 3's rally flag onto the road.
  6. Casts Downpour (key 1) and Helping Hands (key 2) on the road.
  7. Switches to 2x speed (F) and calls wave 1 early (N).
  8. Fast-forwards to a wave-11 husk fight and then to the boss through the `replay` test hook. The hook replays the logic's own reference route.

  Results: all 13 assertions passed (playerCount, phase, mobile horizontal overflow at 390x844, and the 9 self-tests). There were 0 console errors and 0 failed requests. The contact sheet shows each step as it happened: plot hover, build menu with stats, upgrade menu with stat deltas, rally drag with range ring, rain zone and 2x, wave 1 enemies, husk wave with chain counter, boss bar.
- Self-tests checked during the playtest:
  - From `selfTest()` in logic.js, run over the whole reference game: roadBound, blockedStops, coinsNonNegative, huskSameSpot (208 route cracks plus a forced 3→2→1 crack), screenCap (most alive including boss segments: 29).
  - Checks on the live state: liveRoadBound, liveCoinsNonNegative, liveScreenCap, stageFixed (canvas 1280x720).
- `capture_cover`: `assets/cover.png`, 1280x720. It shows a wave-14 battle: towers firing, a chain counter, and the boss preview. The cover was looked at after capture.

## Earlier failures found by the gates and fixed
- `simulate` rejected the first routes ("exceeds 100000 scripted input applications": 128 652 and 144 000). The windows were shortened, and the harness now checks this limit.
- An adversarial review of logic.js found 8 defects, all fixed:
  - P0: a string plot `'length'` set coins to NaN.
  - P1: string plots left orphan guards.
  - P1: prototype keys made `validateAction` throw.
  - P1: boss segments broke the wave-15 cap (69 alive against a cap of 60).
  - P1: the leak event reported lives remaining instead of lives lost.
  - P2: lives could drop below 0.
  - P2: prototype player ids were accepted.
  - P2: `coinIncomeScale` did not apply to the wave-clear bonus.
- The first cover came out cropped because the canvas sat inside a scaled stage. The stage is now sized in real pixels and only the DOM screens are scaled.
- The first playtest failed mobile horizontal overflow. The stage is now `position: fixed`.

## Feel channels in the build (seen in screenshots; not judged)
- Build, upgrade, specialise and sell each have an eased animation and their own sound.
- Hits flash small through wave 9. New pests squash in over 120 ms (style.md); the reduce-motion setting turns this off.
- Coins fly to the purse.
- From wave 10, kills form chains: the pop pitch rises one step per link, and the HUD shows a chain counter.
- The screen shakes only at chains of 10 or more and on boss events, never under reduce-motion or with the pause-panel switch off.
- Hitstop (the battlefield holds while the HUD keeps running): boss arrival 90 ms, each segment shed 50 ms, the caterpillar bursting 140 ms, every tenth chain link 60 ms. Presentation only: the same ticks run afterwards.
- Colour grade (a multiply wash under the HUD): warm day to wave 9, cool dusk from the husk wave, rose for the boss. Moth Lanterns and magic shots add light on top (additive flat discs: a pool on the ground, a halo on the cage), brighter at dusk.
- Downpour soaks the road (darker ground, sky sheen, ripples) and leaves a wet patch that dries over 3.5 s. The doubled blue disc from the effect layer is gone.
- Grass tufts sway in a gust that travels across the field.

## Not verified
- Feel, fun, difficulty for a human player, and sound quality. Headless runs cannot hear audio. The audio check confirmed that every sound renders with peak levels between 0.02 and 0.15, which only shows the sounds are not silent.
- Real GPU, touch input, and browsers other than headless Chromium. Haptics (`navigator.vibrate` on leaks and boss events) never ran: headless Chromium has no vibration.
- Screen-reader speech: the live-region text was read back in the smoke run, but no screen reader was run.
- The hitstop was checked through state (flag set, ticks hold), not seen frame by frame. The spawn squash was not checked at all beyond the code path running without errors.
- This pass's client has not been through the OpenGame `validate`, `simulate` and `playtest` gates yet.

## Known gaps (P2)
1. The reference build wins with no leaks, so the full game may feel easy to a strong player. `enemyHealthScale` is the first lever to try.
2. Resolved in part: the intro card still does not pause the game, but the first time a pest type is ever introduced on this device, its card stays 8 s (not 5.5 s) and 2x speed holds at 1x until it closes. Repeat sightings keep the short card and full speed.
3. Best chain on the result screen counts only chains seen live. Runs that used the `replay` test hook show 0.
4. The weak route always loses at wave 9. That is inside the brief's 8–13 window, but only 1 wave from its lower edge.
5. The music loop is synthesized and short. Generated hero sounds and music, an optional second step in the brief, were not made.
6. The first-run coach's close button is pointer-only. Keyboard players clear the four tips by doing the steps (or by reaching wave 10, where tips stop).
7. No high-contrast or colour-blind mode. Pest rules still read by shape badges (shield, wing, mound) as well as colour.
