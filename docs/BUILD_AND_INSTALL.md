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

## 3. Build a real APK

Requires: Node 18+, JDK 17, Android SDK (command-line tools are enough).

```bash
npm install
npm run build

npm i -D @capacitor/cli
npm i @capacitor/core @capacitor/android

npx cap init "LR MOTORSPORT" com.lrmotorsport.game --web-dir=dist
npx cap add android
npx cap sync android
```

`capacitor.config.json` should look like this before you sync:

```json
{
  "appId": "com.lrmotorsport.game",
  "appName": "LR MOTORSPORT",
  "webDir": "dist",
  "android": { "allowMixedContent": false },
  "server": { "androidScheme": "https" }
}
```

Then:

```bash
cd android
./gradlew assembleDebug          # build/app/outputs/apk/debug/app-debug.apk
./gradlew assembleRelease        # needs a signing config — see below
```

### Signing a release build

```bash
keytool -genkey -v -keystore lr-release.jks -keyalg RSA -keysize 2048 \
        -validity 10000 -alias lr
```

Add to `android/app/build.gradle` (or `android/key.properties` + the standard
snippet), keep `lr-release.jks` and its passwords **out of Git** — `.gitignore`
already blocks `*.jks` and `*.keystore`.

## 4. Build the APK in CI (no local Android SDK)

`.github/workflows/android.yml` is included. Push a tag and it produces a signed
APK as a downloadable artifact. It needs three repository secrets:

| Secret | Meaning |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 lr-release.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD` | alias and key password |

The workflow uses Capacitor's own `android` project, so run `npx cap add android`
once locally and commit the generated `android/` folder first (it is excluded by
`.gitignore` until you do — remove those three ignore lines when you adopt it).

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
