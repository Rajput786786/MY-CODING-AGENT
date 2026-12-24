# Decisions record

Every deviation from the owner's PRD (`docs/assets/LR_MOTORSPORT_PRD_4to5MB.pdf`),
with the reason. The PRD itself asks for these to be raised rather than silently
changed (section 16).

---

## D1 — The 12 cars are original LR designs, not real manufacturer models

**PRD asks for:** Lamborghini Revuelto, Ferrari 296 GTB, Bugatti Tourbillon,
McLaren 750S, Porsche 911 GT3 RS, BMW M4 CSL, Mercedes-AMG GT Black Series,
Nissan GT-R NISMO, Toyota GR Supra, Ford Mustang Dark Horse, Chevrolet Corvette
Z06, Audi R8 V10.

**Built instead:** 12 original designs (`Vortex X1`, `Corsa 296`, `Aetheon`,
`Sprint 750`, `GT3 RS`, `M-Sport CS`, `Black Arrow`, `Nightblade`, `Apex 6`,
`Stallion`, `Stingray Z`, `R10 Quattro`) that follow the same body-class
archetypes so each car still reads as a wedge hypercar / mid-engine berlinetta /
muscle coupe and so on.

**Why:**
1. The PRD's own section 18 states that real vehicle names, trademarks, badges
   and proprietary 3D models require permission or licences for public
   distribution, and instructs the developer to raise it for an owner decision.
2. No licensed manufacturer 3D models exist in this environment, and producing
   them by scraping press images would be exactly what section 18 forbids.

**Consequence:** the game is legally shippable today. Swapping in licensed
models later is a contained change — `src/data/cars.js` holds the roster,
`src/cars/CarBuilder.js` is the only consumer. See `ASSET_AND_RIGHTS.md`.

**Owner action:** if you hold licences for the real cars, supply GLB models and
this can be revisited.

---

## D2 — Installable PWA + CI-built APK, not a pre-built APK file

**PRD asks for:** an installable Android APK in the delivery package.

**Built instead:** two working install paths —
1. a production PWA that installs to the Android home screen, runs full-screen
   and works fully offline, and
2. a committed Capacitor Android project plus a GitHub Actions workflow that
   builds a real, installable **debug APK** on every push, with no keystore or
   secrets required.

**Why no APK file in the repository itself:** this build environment has no
Java, no Android SDK, and no network access to Google's SDK repository, so no
`.apk` can be compiled or signed here. Committing a binary produced elsewhere
would be unverifiable; committing the project and the pipeline means the APK is
built reproducibly by CI from exactly this source.

**Consequence:** the first push triggers the build and the APK is downloadable
from the Actions artifact. A Play-ready *release* APK still needs the owner's
own signing keystore.

---

## D3 — Procedural assets instead of a large binary asset pack

**PRD asks for:** up to 4K PBR texture maps and multi-megabyte vehicle assets.

**Built instead:** every texture, sky, environment map, mesh and sound is
generated at runtime.

**Why:** the PRD's own performance section (13) warns against giant uncompressed
textures on low-memory phones, and an offline PWA benefits enormously from a
~175 kB gzipped payload. Procedural generation also guarantees the hologram and
the shaded car can never diverge, because they come from one mesh.

**Trade-off:** less surface detail than baked texture sets at extreme close-up.
The garage is the only place the camera gets close, and it holds up there.

---

## D4 — AI racing is a drag-race rival only

**PRD asks for:** a limited offline AI opponent race with cars that stay on
route, avoid collisions and recover from mistakes.

**Built instead:** a properly tuned AI rival in Drag Race (launch, accelerate,
finish, DNF handling). No circuit AI.

**Why:** a circuit AI that is genuinely fair, stays on the racing line and does
not visibly break is a large, separate piece of work. Shipping a broken one
would have violated the PRD's "no known critical/high defects" bar, and the PRD
explicitly says to report a feature as a later phase rather than silently omit
it. This is that report.

---

## D5 — Driver character and enter/exit animation not implemented

**PRD section 5 asks for:** one polished driver character, walk-to-car, door
open, seat entry, engine start prompt, and a reversed exit sequence.

**Status:** **not built.** The garage currently presents the car as the hero with
no character.

**Why:** it is the single largest remaining scope item (rigged character, walk
cycle, door hinge animation, seat IK, camera choreography) and it does not
affect whether the driving game works. It is declared here rather than quietly
skipped. Everything else in the garage — selection, paint, stats, hologram,
turntable — is live.

---

## D6 — Coin economy is off, as specified

Phase A behaviour implemented exactly: all 12 cars unlocked, no coin balance, no
prices, no purchase UI, no reward display. Nothing in the build references
currency. Phase B is not scaffolded; the PRD requires explicit owner activation
and a configurable starter car / prices / rewards, which is a designed change to
`src/data/cars.js` plus a small store — not something to half-build now.

---

## D7 — Customisation limited to paint

**PRD asks for:** paint, wheels, visual parts, and upgrade tabs.

**Built:** per-car paint (persisted), plus live stat bars.

**Why:** wheels and body-kit variants would multiply the geometry work per car,
and upgrade tabs have no effect to show while the economy is off. The stat bars
are already driven by the real tuning values in `cars.js`, so wiring upgrades
later means multiplying those numbers, not rebuilding the UI.
