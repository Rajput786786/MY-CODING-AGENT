# Build, install and package for Android

## 1. Run it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # headless checks
npm run build      # dist/
npm run preview    # serve dist/ on 0.0.0.0:4173
```

## 2. Install on Android as a PWA (works right now, no build tools)

1. Deploy `dist/` to any static host (Netlify, Vercel, GitHub Pages, Cloudflare
   Pages). The build is fully static and uses relative paths, so it also works
   from a subdirectory.
2. Open the URL in **Chrome on Android**.
3. Menu → **Add to Home screen** → Install.

Result: full-screen landscape app, own icon, works with no network after the
first load. This is a real install, not a bookmark.

**From your own machine over LAN:** `npm run preview` prints a
`http://<your-ip>:4173` URL — open that on the phone. Note the service worker
requires HTTPS or `localhost`; over plain LAN HTTP the game still runs, but
offline caching will not register.

## 3. Get a real APK — no local Android SDK needed

The Capacitor Android project is **already committed** (`android/`), and
`.github/workflows/android.yml` builds a debug APK on every push. A debug APK is
signed with the standard debug key, so it installs straight onto your phone
without any keystore, secrets or account setup.

1. Push this branch to GitHub.
2. Open the repo → **Actions** → **Android APK** → the newest run.
3. Download the artifact **`lr-motorsport-debug-apk`** (a `.zip`).
4. Unzip, copy `LR-MOTORSPORT-3D-xxxxxxx.apk` to the phone, tap it, allow
   "install from unknown sources".

The workflow runs `npm test` first, so a broken build never gets packaged.

## 4. Build the APK locally

Requires: JDK 17 and the Android SDK.

```bash
npm ci
npm run build && npx cap sync android     # or: npm run android:sync
cd android && ./gradlew assembleDebug     # -> app/build/outputs/apk/debug/app-debug.apk
```

### Signed release build

A release APK needs its own keystore (debug keys are not acceptable for
distribution):

```bash
keytool -genkey -v -keystore lr-release.jks -keyalg RSA -keysize 2048 \
        -validity 10000 -alias lr
```

Keep `lr-release.jks` and its passwords **out of Git** — `.gitignore` already
blocks `*.jks` and `*.keystore`. Pass the signing config to Gradle via
`android/key.properties`, or use the injected-signing flags shown in the
commented block at the bottom of `android.yml`.

### Build configuration already set

| Setting | Value | Why |
| --- | --- | --- |
| `applicationId` | `com.lrmotorsport.game` | |
| `minSdkVersion` | 24 (Android 7.0) | matches the spec's Android 7 floor |
| `targetSdkVersion` | 34 | |
| Orientation | `sensorLandscape` | the game is landscape-only |
| Launcher icons | generated from the LR logo | all densities + adaptive |

## 5. Verifying a build before you hand it out

```bash
npm test                                   # logic, geometry, physics, sessions
npm run build && npm run preview           # click through every screen
```

Manual pass: boot → intro → menu → garage → every car → paint → hologram →
each track → each mode → pause → resume → results → settings → airplane mode
and repeat the core loop.

## 6. Performance notes

Quality tiers are chosen automatically from `deviceMemory` /
`hardwareConcurrency` and can be overridden in Settings → Graphics.

| Tier | Pixel ratio | Shadows | Intended device |
| --- | --- | --- | --- |
| Low | 1.0 | off | 2–3 GB RAM, older phones |
| Balanced | ≤1.6 | 1024 map | default mid-range |
| High | ≤2.0 | 2048 map | modern flagship |

If a device struggles: settings → Graphics → Low. The largest per-frame cost is
the shadow pass over the car; dropping to Low removes it entirely.
