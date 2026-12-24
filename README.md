# LR MOTORSPORT 3D

An offline 3D racing game: drag racing, drifting, speed tests, time trials and free
driving across two hand-built environments. Built with Three.js and shipped as an
installable PWA, so it runs on Android (and iOS, and desktop) without an app store.

**Every asset is generated at runtime.** There are no model downloads, no texture
files, no audio files and no third-party art. The whole game is ~175 kB gzipped.

---

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # headless physics / geometry / session checks
npm run build    # production bundle in dist/
npm run preview  # serve the production build
```

## Playing on a phone

1. Open the deployed URL (or your machine's LAN address from `npm run dev`).
2. Chrome → menu → **Add to Home screen**. It installs full-screen, offline, with
   its own icon. iOS Safari: Share → Add to Home Screen.

Or build a real APK — see [`docs/BUILD_AND_INSTALL.md`](docs/BUILD_AND_INSTALL.md).

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| Accelerate | Gas pedal | `W` / `↑` |
| Brake | Brake pedal | `S` / `↓` |
| Steer | ◀ ▶ buttons | `A` `D` / `←` `→` |
| Handbrake / drift | HB button | `Space` |
| Change camera | ◎ button | `C` |
| Pause | ❚❚ button | `Esc` / `P` |
| Restart | — | `R` |

## Features

- **12 original supercars**, procedurally modelled from a real side-profile
  extrude with wheel arches cut into the outline, tapered plan and tumblehome.
  Each has its own mass, grip, gearing, drag curve and top speed.
- **Two environments** — *Nature Run* (2.35 km, mostly straight, gentle bends)
  and *Airport Runway* (2.32 km, 58 m wide, open drift space).
- **Five modes** — Drag Race (400 m vs an AI rival), Drift Challenge, Speed Test
  (0–100 / 0–200 / top speed), Time Trial, Free Drive.
- **Garage** — turntable showroom, per-car paint, live stat bars, and a
  wireframe **hologram** built from the same geometry as the finished car.
- **Four cameras** — cockpit, close chase, far chase, elevated.
- **Fully synthesised audio** — engine note tracks RPM through a harmonic
  oscillator bank; tyre scrub, wind, ambience and UI cues are all Web Audio.
- **Offline-first** with a versioned, corruption-tolerant local save.

## Architecture

```
index.html            canvas + UI root
src/
  main.js             bootstrap, WebGL probe, service worker registration
  core/
    App.js            renderer, quality tiers, screen router, race lifecycle
    Save.js           versioned localStorage with non-destructive recovery
    Input.js          keyboard + touch + tilt, normalised channels
    Audio.js          procedural engine / wind / skid / music synthesis
  data/
    cars.js           12 vehicle definitions (dims, shape, tuning, paints)
    tracks.js         centrelines, widths, modes, loading tips
  cars/
    CarBuilder.js     parametric body, wheels, lights, aero, hologram
  world/
    TrackBuilder.js   spline → road ribbon, markings, barriers, decor, gantries
    textures.js       procedural asphalt, gravel, sky and studio environment
  vehicle/
    Vehicle.js        arcade-sim handling model
  scenes/
    Garage.js         showroom scene
    Race.js           race session, cameras, particles, all five modes
  ui/
    UI.js             every screen and the HUD
tests/
  smoke.mjs           geometry, track maths, physics, autopilot lap
  session.mjs         full race session per track/mode, headless
```

### Notes on two things that are easy to get wrong

**Handling.** Lateral grip is a spring on sideways velocity whose stiffness is
divided by speed, so the steady-state slip angle stays constant (~0.03 rad
gripping, ~0.22 rad on the handbrake) instead of becoming ice at 300 km/h and
glue at 30 km/h. World velocity is rebuilt from the *current* heading before the
body rotates — doing it the other way deletes all slip and the car can never
drift. `tests/smoke.mjs` asserts both behaviours.

**Cars.** `CarBuilder` extrudes a genuine side-profile polygon (with wheel arches
cut into the lower edge) across the car's width, then tapers it in plan and
cross-section. That keeps 12 visually distinct silhouettes at ~3,200 triangles
each, and it means the hologram can be generated from the exact same mesh.

## Assets and rights

The vehicles are **original designs** belonging to this project, not
reproductions of real manufacturer models. See
[`docs/ASSET_AND_RIGHTS.md`](docs/ASSET_AND_RIGHTS.md) before substituting any
licensed car, logo or sound.

## Source specification

The owner's product requirements and visual references are committed under
`docs/assets/`. Where this build deviates from them, the reason is recorded in
[`docs/DECISIONS.md`](docs/DECISIONS.md).

## Licence

Unlicensed / all rights reserved unless a licence is added. Third-party licences
(Three.js — MIT) are listed in `docs/ASSET_AND_RIGHTS.md`.
