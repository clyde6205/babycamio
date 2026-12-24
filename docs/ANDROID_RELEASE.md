# Building the BabyCam.io Android app

The `android/` folder is a complete Capacitor platform (application ID `io.babycam.app`). The app shell
loads `https://babycam.io` (HTTPS only; cleartext and backups are disabled) and bundles `dist/` as an offline fallback.

## Requirements
Node 20+, JDK 21, Android SDK (platform 36). Android Studio brings all of them.

## Debug APK (no secrets needed)
```bash
npm ci && npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
# -> android/app/build/outputs/apk/debug/app-debug.apk
```
Debug builds use Google's sample AdMob App ID, so no real ads are served.

## Signed release (Play upload)
Nothing secret is stored in git. Provide these as environment variables or `-P` Gradle properties:

| Name | Purpose |
|---|---|
| `BABYCAM_VERSION_CODE` | Integer, must go up with every Play upload |
| `BABYCAM_VERSION_NAME` | e.g. `1.1.0` |
| `BABYCAM_ADMOB_APP_ID` | Production AdMob App ID (`ca-app-pub-…~…`); without it the build warns and uses the sample ID |
| `BABYCAM_KEYSTORE_FILE` | Absolute path to the upload keystore (kept outside the repo) |
| `BABYCAM_KEYSTORE_PASSWORD`, `BABYCAM_KEY_ALIAS`, `BABYCAM_KEY_PASSWORD` | Keystore credentials |

```bash
export BABYCAM_ADMOB_APP_ID=... BABYCAM_VERSION_CODE=2 BABYCAM_VERSION_NAME=1.0.1
export BABYCAM_KEYSTORE_FILE=... BABYCAM_KEYSTORE_PASSWORD=... BABYCAM_KEY_ALIAS=... BABYCAM_KEY_PASSWORD=...
npx cap sync android
cd android && ./gradlew bundleRelease   # AAB for Play
./gradlew assembleRelease               # signed APK
```
Without the keystore variables, `assembleRelease` produces an unsigned APK.

## Permissions declared
Camera, microphone, audio settings, wake lock, notifications (Android 13+), network state. Camera/microphone hardware is
optional so Viewer mode installs on any device.
