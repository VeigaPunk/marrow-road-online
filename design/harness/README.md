# Marrow Road logic harness

`sim.mjs` loads `../../logic.js` the way OpenGame's `GameRuntime` does (null-prototype
vm context, seeded `ctx.random`, no clock, 50 ms timeout per runtime call) and replays
the three simulate routes plus the 50-tick validation smoke.

Run from `marrow-road/` (the game directory):

    node design/harness/sim.mjs            # gate run; exit 0 only when every gate passes
    node design/harness/sim.mjs --seeds 5  # rerun all routes with 5 extra seed strings

Gates (exit 0 requires all):
- reference route: game over, exactly one winner, >= 1 life
- weak route: game over, no winner, final wave 8-13
- idle route: game over, no winner, wave <= 3, tick < 2500
- route budget: reference and weak <= 100000 scripted input applications (real simulate cap)
- selfTest(): roadBound, blockedStops, coinsNonNegative, huskSameSpot, screenCap all pass
- smoke: seed 'validation', 50 ticks from 0 with noop + viewFor (< 1 MiB) + summarize (< 32 KiB)
- every runtime call under 50 ms (`selfTest` uses its own 60 s cap; it simulates a full game)

Also checked: route shape (<= 1000 steps, ticks 1-10000, <= 16 actions per tick),
policy (no Math.random / Date.now / import / require in code, comments ignored),
viewFor < 1 MiB and summarize < 32 KiB at sampled ticks.

Writes `design/harness/weak-route.json` (a plain JSON step array) whenever `weakRoute()` has a valid shape.
Prints the route table, max ms per call kind, selfTest checks, smoke sizes and gates.
Exit codes: 0 pass, 1 any gate fails, 2 bad arguments.

## Browser smoke (`browser-smoke.mjs`, dev-only)

Serves the game folder and drives headless `/usr/bin/chromium` through Playwright (resolved from fnm's global
`node_modules`; `npm -g playwright`). Sessions: desktop pointer, keyboard-only, phone 390x844, touch-only on a
landscape phone 844x390 (build, upgrade and sell with the tap-twice ring, wave call, both abilities, Cancel, rally
flag drag, speed, pause, mute), reduced motion, a stage without a 2D context, and the site's Android download page
(`app/`) at phone and desktop sizes. Each checks 0 console errors and 0 failed requests (workspace `/motion-api/`
assets excepted); the game sessions also check `runSelfTests()` and that a first session reaches the result screen.

The keyboard session's hitstop check waits for the boss's arrival itself. The client seeds the rules from
`Math.random`, so the final wave starts on a different tick every run (about 5800 to 6800): the check replays the
reference defence one tick at a time until that wave starts, lets the game run, and wants the hold while the boss
still has all ten segments. For that check the page's frame clock is capped at one step per frame, so a frame
that runs late cannot start and finish the five-step hold between two looks at the state.

    node design/harness/browser-smoke.mjs [--port 4304] [--base /marrow-road-online/] [--url URL] [--out DIR]
        [--only desktop,keyboard,phone,touch,reduced,nocanvas,app]

`--base` serves the folder under that path, as GitHub Pages does, so an absolute `/...` URL shows up as a failed
request. `--url` runs the same sessions against a published site instead of a local server.
Screenshots go to `--out` (default `.smoke/`, ignored by git and by the workspace sync). Exit 0 only when every check passes.
