# Project status

Last updated with the first playable build.

## What works

| Area | State |
| --- | --- |
| Boot, splash, cinematic intro (skippable, 7 s) | Working |
| Main menu, garage, settings | Working |
| 12 cars, selection, per-car paint, stat bars | Working |
| Hologram preview (wireframe from the same mesh, scan band) | Working |
| Two tracks — Nature Run 2.35 km, Airport Runway 2.32 km | Working |
| Drag Race 400 m vs AI rival, drift, speed test, time trial, free drive | Working |
| Countdown, HUD, pause, restart, results, personal bests | Working |
| Four cameras (cockpit, close, far, elevated) | Working |
| Touch controls + keyboard | Working |
| Procedural engine / tyre / wind / UI audio, music bed, volume mixing | Working |
| Versioned local save, corrupt-blob recovery, settings persistence | Working |
| Quality tiers, automatic device detection | Working |
| Offline (service worker) | Working in production builds |

## Not built (declared, not hidden)

| Item | Why |
| --- | --- |
| **Driver character + enter/exit car animation** (PRD §5) | Largest remaining scope item; does not affect whether driving works. See `DECISIONS.md` D5. |
| Circuit AI racing (PRD §4) | Only the drag-race rival is implemented. D4. |
| Wheel / body-part customisation and upgrade tabs (PRD §7) | Paint only. D7. |
| Real manufacturer car models (PRD §6) | Rights. D1 — original designs delivered instead. |
| Signed **release** APK | Debug APK now builds in CI with no secrets. A Play-ready release APK needs your own keystore. |
| Coin economy (Phase B) | Off by design; requires explicit owner activation. D6. |
| Visual damage, nitro, traffic, city map | Optional / Phase C in the PRD. |

## APK build status

The CI pipeline has been run end to end on GitHub:

| Check | Result |
| --- | --- |
| Workflow | `Android APK` — success (1 m 14 s) |
| `npm test` before packaging (dom + smoke + session) | passed |
| Gradle `assembleDebug` | success |
| Artifact `lr-motorsport-debug-apk` | 5,078,307 bytes, not expired |
| Retention | 30 days from the run |

Run history:

| Run | Duration | Notes |
| --- | --- | --- |
| `51555288045` | 1 m 33 s | first APK — shipped the overlay bug |
| `51557244501` | 11 s | failed: `npm test` broke on Node 20 (jsdom) |
| `51557429012` | 1 m 21 s | v0.1.1 — overlay bug fixed, Node 22 |
| `51557800314` | 1 m 14 s | stable debug signing so updates install in place |

Download: GitHub → **Actions** → **Android APK** → newest run → **Artifacts**.
This is a debug-signed APK: perfect for testing on a phone, not for store
distribution (that needs the owner's own keystore — see `BUILD_AND_INSTALL.md`).

The debug key lives in `android/app/lr-debug.p12` (alias `androiddebugkey`,
password `android`). It is committed on purpose so that every CI build shares
one signature and a new APK installs straight over the previous one. Debug keys
are public by convention and must never be used for a release build.

## How this build was verified

`npm test` runs two headless suites (no browser required):

**`tests/smoke.mjs`**
- all 12 cars: 4 wheels, bounding box within ±35 % of specification, ~3,200
  triangles each, no non-finite vertices, stat bars in range
- both tracks: length, sample density, start pose, lateral projection accuracy
  (±0.4 m on a 3 m probe), off-road detection
- all 12 cars, 30 s full-throttle: top speed within 2 % of spec, 0–100 time
  sane, no NaN, no straight-line drift
- steering and handbrake produce a real drift (slip ≈ 0.42 rad)
- off-road reduces speed
- a pure-pursuit autopilot completes both tracks (max deviation < 0.5 m)

**`tests/session.mjs`**
- every track × every mode: countdown emits 3–2–1 and exactly one GO, the run
  finishes (free drive wraps instead), HUD values stay finite, results rows are
  non-empty, best-record metric is sane
- drift mode scores from slides and cannot run away
- all four cameras cycle and stay finite

## Fixed: the "UNABLE TO START" bug (v0.1.1)

The first APK showed an empty **"UNABLE TO START"** panel covering a perfectly
healthy game. Cause: `src/style.css` declared `.boot-error { display: flex }`,
which outranks the browser's built-in `[hidden] { display: none }` rule. The
full-screen panel therefore sat at `z-index: 100` over the running game at all
times, with an empty message because nothing had actually failed.

Fix: a global `[hidden] { display: none !important; }` guard, plus a boot
watchdog and a self-diagnosing error panel (WebGL support, renderer, viewport,
shell, user agent) so a real failure can never again be silent.

Regression cover: `tests/dom.mjs` asserts that `#boot-error` and `.rotate-hint`
compute to `display: none` on a healthy boot. Reintroducing the bug fails the
suite with `got "flex"`.

## Known limitations

1. **Not yet verified on real Android hardware.** Physics, geometry and session
   logic are covered headlessly; the rendered result has only been checked in a
   desktop browser. Android 7–16 compatibility cannot be claimed until it has
   actually been run on devices — do not repeat that claim until then.
2. **Cockpit camera is approximate** — the interior is low-poly (dash, wheel,
   seats). It reads correctly but is not a modelled cabin.
3. **No car-to-car collision.** The drag-race rival can overlap the player.
4. **No track-edge geometry collision beyond the barrier clamp** — you scrape
   along the barrier line rather than deforming or stopping hard.
5. **Hologram is per-part `EdgesGeometry`**, so extremely close inspection shows
   silhouettes rather than true per-triangle wireframe.
6. **Service worker only registers in production builds**, by design, so the dev
   server never serves stale code.

## Suggested next steps, in order

1. Run on a real Android device; fix whatever the Low tier exposes.
2. Driver character with enter/exit sequence (the last big PRD gap).
3. Circuit AI using the existing waypoint spline.
4. Wheel and body-part customisation.
5. Capacitor + CI APK (see `BUILD_AND_INSTALL.md`).
6. Only then, Phase B economy on the owner's explicit instruction.
