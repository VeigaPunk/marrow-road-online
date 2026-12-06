# Android app and public site: release report

What ran before the first publish, on branch `tower/release/marrow-road`. The device is the emulator `medium_phone`
(Android 16, 2400×1080 landscape, Google APIs). Everything here ran against the release-signed APK built by
`tools/build-apk.sh` from the committed tree.

## Build

- `tools/build-apk.sh` → `marrow-road-1.0.0.apk`, 132148 bytes, SHA-256
  `2d040b76eef9f974aee8d90ee130da3d87a8338372900bd0d3c4566ed54d68c2`, signing certificate SHA-256
  `c02cf69279d942d8c4cce1e17a8a9dd5e29ab89004ea4fcc586a9f22463113c1` (a new RSA 4096 key, created by the script on the
  first build). A second build from the same tree gave the same SHA-256.
- `apksigner verify --min-sdk-version 26`: verifies (APK Signature Scheme v2 and v3).
- `aapt2 dump badging`: package `io.github.veigapunk.marrowroad`, `versionCode='1' versionName='1.0.0'`,
  minSdk 26, targetSdk 36, compileSdk 36, landscape.
- `aapt2 dump permissions`: none. The game needs no network and no device feature.
- `assets/` = exactly the 9 git-tracked runtime files (`git ls-files index.html client.js logic.js style.css src`),
  each with the same git blob id as the commit. Nothing from `design/` (including the dev-only
  `design/harness/browser-smoke.mjs`), `tools/`, `app/` or `android/` is in the APK.

## Device

- The device smoke script (install, launch, 12 s alive, tap, logcat): `RESULT: PASS`, 0 WebView
  console error lines. Both screenshots show the title over the demo battle; the 16:9 stage fills the full height of
  the landscape screen with even dark bars left and right; the HUD, title panel and sound button are all inside the
  screen, nothing clipped. The title's Android app link is hidden inside the app, as intended.
- A touch-only opening by `adb shell input` (taps and one swipe), after clearing the app's data: Play; first tap on
  the Pea Slingers in the first plot's ring showed its card with "Tap again to buy", the second tap built it; a Scarecrow Post
  the same way; the scarecrow's flag dragged along the road; Start wave 1; Downpour tapped (the Cancel button and
  "Tap the road to cast" appeared beside the abilities) and cast on the road; Helping Hands cast; 2x speed on and
  off; the pea slingers upgraded to level 2 through the ring; pause. Back closed the pause panel and the game ran on;
  Back closed an open ring; Back with nothing open sent the app to the home screen (launcher focused); reopening
  showed the game waiting on the pause panel; the sound button muted. 18 screenshots, all looked at; logcat had no
  fatal exception, no ANR and 0 WebView console error lines.
- Audio in the background: while playing, the app held one started AAudio stream. **Gap found and fixed**: in the
  first build that stream stayed started after the app left the screen (music and effects were already stopped by the
  pause, but the output stayed open). The page now suspends its audio context when hidden and resumes it when shown;
  on the rebuilt APK, 5.5 s after Back to the home screen the app had no audio stream at all.
- **Gap found and fixed** on the device screenshots: the fading new-pest card was drawn over the touch Cancel button.
  The button now draws above it.

## Touch play

Everything the game asks for can be done by touch: build, upgrade, specialise and sell through the ring (first tap
shows the item's card and range, second tap buys), the rally flag (drag it, or Move guards in the ring then tap the
road), both abilities and a Cancel button while aiming or placing, next wave, 2x speed, pause, mute, menus. On touch
screens the prompts name the touch control (first-game tips, How to Play, the stats card) and the key caps on the HUD
and the pause panel's key list are hidden. The browser smoke's touch session (Chromium with touch emulation,
landscape 844×390) checks each of these.

## Web

- `node design/harness/browser-smoke.mjs --port 4304 --base /marrow-road-online/` (the folder served under the
  Pages path, so an absolute URL would fail): 95 checks across desktop, keyboard, portrait phone, touch, reduced
  motion, no-canvas and the `app/` page at 390×844 and 1280×800. Every session: 0 console errors, 0 failed requests;
  `runSelfTests()` passes and the first session reaches the result screen. One run reported 94/95 with
  "keyboard: boss arrival triggers hitstop" failing; three keyboard-only reruns passed 25/25. The same check also failed
  once on the unchanged `main` before this work (56/57). The cause was the check, not the game: see 1.0.1 below.
- `node design/harness/sim.mjs`: PASS, as before.
- `tools/sync-game.mjs`: 22 files, nothing under `android/`, `app/`, `tools/` or `README.md`.

## Not checked

- A real phone: touch feel, sound heard through a speaker, Android 8–15 (the emulator runs Android 16).
- Back on Android 12L and older uses `onBackPressed`; only the Android 16 path (`OnBackInvokedCallback`) ran.

## 1.0.1 (version code 2)

A finishing pass on the public game; no rules, balance, save or seed change (`logic.js` untouched).

- Changes a player sees: on small stages the enlarged sound button sat over the right end of the wave button and
  now sits just above it; the build ring's stats card drops below the first-game tip strip instead of covering it,
  and the tip's pointer is put away while the ring it points at is open; the Downpour tip no longer blinks as the
  pest count crosses four; touch aiming names the ability and says what it does beside Cancel; a lost game ends with
  one of the game's tips and leaves out a chain count of zero; N gets a key cap like F and Space.
- The hitstop check: the client seeds the rules from `Math.random`, so the final wave starts anywhere from about tick
  5800 to 6800, and the old check replayed to tick 6385 and took any hitstop in the next 12 s. On early seeds the
  boss had already arrived (a later segment-shed hitstop stood in); on late seeds the 90 ms hold could fall between
  two looks when frames ran late. With 130 ms of extra work per frame, looking at the state once per frame saw the
  hold in 2 of 4 runs; the game held every time. The check now replays to the start of the final wave, wants the
  hold with all ten segments on, and caps the page's frame clock at one step per frame while it looks: 4 of 4 under
  the same load, 6 of 6 keyboard sessions run in parallel.
- `tools/build-apk.sh` twice: 133324 bytes, SHA-256 `5fac839656dec52283e8c669d767f1345038e6ecf91c1a80d356259c0d48671b`
  both times; certificate `c02cf692…63113c1` (the same key). `apksigner verify --min-sdk-version 26`: v2 and v3.
  `aapt2`: versionCode 2, versionName 1.0.1, no permissions. `assets/` = the 9 tracked runtime files, same blob ids.
- Device (Android 16 emulator): 1.0.0 installed fresh, tips hidden, a game lost in wave 2, sound off; 1.0.1 installed
  over it with `adb install -r`: the title still showed "Best: reached wave 2", the sound button was still off and
  Play opened with no tip strip. Then a first touch session on 1.0.1 with cleared data (How to Play, a card on the top
  plot clear of the tip strip, build by two taps, flag drag, both abilities with the new hint, Cancel, upgrade, pause,
  Back three ways, background and return): no fatal exception, no ANR, 0 WebView console errors, no audio stream
  5.5 s after leaving. The device smoke script: `RESULT: PASS`.
