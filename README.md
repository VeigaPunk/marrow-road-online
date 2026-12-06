# Marrow Road

A harvest-fair tower defence: garden folk build towers beside a winding dirt road and hold off fifteen waves of pests before they reach the fair gate.

**[Play in the browser](https://veigapunk.github.io/marrow-road-online/)** · **[Download the Android app (APK)](https://github.com/VeigaPunk/marrow-road-online/releases/latest/download/marrow-road.apk)** · [Latest release](https://github.com/VeigaPunk/marrow-road-online/releases/latest)

![The build ring open on a plot beside the road in wave 7, with the Moth Lantern's card, while scarecrow guards hold a column of pests](docs/marrow-road-build.png)

## How to play

Pests march along the road from the left towards the fair on the right. Every pest that gets through costs lives; you start with 20, and the game is lost when they run out. Survive all fifteen waves, the last one led by the Great Caterpillar, and the fair is saved: one to three stars, depending on how many lives are left.

- **Build** on the twelve plots beside the road. Coins come from popped pests and cleared waves.
  - **Scarecrow Post**: three straw guards stand on the road and hold pests in place so the shooters get free shots. Drag its flag to move the guards.
  - **Pea Slingers**: quick single shots at ground pests and flyers alike.
  - **Moth Lantern**: magic light that ignores armour. Snails hate it.
  - **Pumpkin Mortar**: slow, wide splash against ground pests. Flushes moles out.
- **Upgrade** a tower to level 3, then choose one of two specialisations for level 4. Selling returns 60% of what you spent.
- **Abilities**: Downpour rains on a patch of road, damaging and slowing everything in it; Helping Hands drops two temporary guards onto the road. Both recharge.
- **Call the next wave early** for bonus coins, if your defence can take it.

Late in the game husk beetles crack into smaller beetles when they die, and a good shot sets off a chain.

![The final wave at dusk: the Great Caterpillar on the road, a pumpkin shell bursting and a chain counter running](docs/marrow-road-boss.png)

### Controls

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Build, upgrade, sell | Tap a plot, then tap a ring item twice (once to see it, once to buy) | Click a plot, then a ring item | Tab or arrows pick a plot, Enter opens it, arrows and Enter buy |
| Abilities | Tap the button, then the road; Cancel puts it away | Click the button, then the road | 1 or 2, aim with the arrows, Enter |
| Move a scarecrow's guards | Drag its flag, or Move guards in its ring | Drag its flag | Move guards in its ring, then arrows and Enter |
| Next wave, 2x speed, pause | The buttons on screen | The buttons on screen | N, F, Space |
| Back out | Tap away from the ring; Cancel while aiming | Right-click | Esc |
| Sound | The button at the bottom right | The button at the bottom right | M |

On a phone, turn it sideways: the road is a wide landscape stage. The first game shows four short tips; the cross on a tip hides them for good.

The game is free, needs no account and sends nothing anywhere. Your best result, your sound and screen-shake settings and the tips you have seen are kept by your browser on your own device.

## Running it yourself

There is no build step and no server code: the game is plain HTML, CSS and JavaScript modules, and every picture and sound is drawn or synthesised by the code itself. Serve the folder with any static file server and open it:

```sh
python3 -m http.server 8080
# http://localhost:8080/
```

Useful address options: `?motion=reduce` turns off screen shake and pop-in motion (the system's reduced-motion setting does the same), `?shake=0` turns off screen shake only, and `?coach=1` shows the first-game tips again.

## Checks

```sh
# rules: three scripted games, self-tests, timing
node design/harness/sim.mjs

# headless Chromium: mouse, keyboard, phone and touch sessions, reduced motion,
# the Android download page; 0 console errors and 0 failed requests
node design/harness/browser-smoke.mjs --base /marrow-road-online/
```

The browser check needs Chromium at `/usr/bin/chromium` and Playwright (`npm install -g playwright`). `design/verification.md` records what the checks covered and what they cannot judge.

## Android app

**[Download marrow-road.apk](https://github.com/VeigaPunk/marrow-road-online/releases/latest/download/marrow-road.apk)**: one tap on the phone downloads the app from the [latest release](https://github.com/VeigaPunk/marrow-road-online/releases/latest); open the file to install it. It needs Android 8.0 or later. The app is not in the Play Store, so Android asks you to allow installs from your browser the first time; the [download page](https://veigapunk.github.io/marrow-road-online/app/) walks through it and lists the signing certificate's fingerprint for anyone who wants to check the file.

The app is the same game full-screen in landscape, played by touch. It needs no network connection and asks for no permissions. Your best score and settings stay on the phone. The Back button closes whatever is open in the game (the build ring, aiming, the pause panel); with nothing open it leaves the app, and the game waits paused until you come back.

Building it yourself is only for people changing the app. `android/` is the small native wrapper. `tools/build-apk.sh` builds the signed release APK; it needs JDK 17 or newer, the Android SDK (platform 36 and build-tools) and a signing key described at the top of that script. Only the game files tracked by git are packed into the APK. `tools/release-apk.sh` publishes the built APK as the latest release of the public repository (`--dry-run` shows what it would do).

## Credits and third-party

- The game, its art, its sound effects and its music are original and made entirely in code for this game (Canvas 2D drawing in `src/render.js`, `src/fx.js` and `src/ui.js`; Web Audio synthesis in `src/audio.js`). It ships no images, fonts, recordings or third-party code. `design/assets.csv` lists every asset.
- The two pictures in `docs/` are screenshots of the game running in a browser; the game itself does not load them.
- The Android launcher icon is an original vector drawing made for the app.
- The Android wrapper uses [AndroidX WebKit](https://developer.android.com/jetpack/androidx/releases/webkit) (Apache License 2.0) and is built with Gradle; `android/gradle/wrapper/` holds the Gradle wrapper (Apache License 2.0).
- The browser checks use [Playwright](https://playwright.dev/) (Apache License 2.0); it is not part of the game or the app.
