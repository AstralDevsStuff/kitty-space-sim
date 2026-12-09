# Kitty Space — Android APK

This is a **real native-shell app** (Capacitor WebView + the packed Vite `dist/` assets). It is **not** a Safari/Chrome bookmark.

The Vercel web game is unchanged: https://kittyspacesim.vercel.app

## Build

Needs Node 24+, JDK **21** (this PC also has JDK 25; the script prefers 21), and the Android SDK.

```bash
cd aether
npm install
npm run android:apk
```

That runs `vite build`, `npx cap sync`, then Gradle `assembleDebug`. First run installs command-line tools into `%LOCALAPPDATA%\Android\Sdk` if `ANDROID_HOME` is empty (Google's 2026 `android` CLI, packages like `platforms/android-37.0`).

Sideload either copy (same file, ~49 MB debug APK):

- `aether/KittySpace-debug.apk`
- `aether/android/app/build/outputs/apk/debug/app-debug.apk`

## Install on the phone

1. Copy `KittySpace-debug.apk` onto the phone (USB, Drive, etc.).
2. **Settings → Security** (wording varies) → allow **Install unknown apps** for Files or Chrome.
3. Open the APK → **Install** → open **Kitty Space**.
4. Landscape, no browser chrome. Rockets load from the APK (`public/models` is inside `dist/` and the APK).

USB (Developer options → USB debugging), from this PC:

```bash
"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" install -r KittySpace-debug.apk
```

This debug APK is **not** Play Store–signed. Listing on Play is a different job: Google Play account (~$25), an upload keystore, store listing, review.

## iPhone (honest)

`aether/ios/` is a Capacitor Xcode project generated on Windows. **You still cannot compile, sign, or App Store–ship an IPA from this PC.** Apple requires a Mac, Xcode, and a paid Apple Developer account ($99/year). Open `ios/App/App.xcodeproj` on a Mac later; Capacitor 9 wants a current Xcode.

Without a Mac, the only legitimate iPhone home-screen path is the web app in Safari → Share → **Add to Home Screen**. That is a PWA bookmark, not a native IPA.

Do not use pirate IPA stores. AltStore / Sideloadly (if a computer can talk to the phone) last **7 days** per Apple ID and are not an App Store install.

## Legal

The APK bundles the same GLBs as the web build. CC BY models need the in-game **Credits** attribution (already there). Saturn V is CC BY-ND (shown unmodified). **Ares V** is Sketchfab Standard — local/personal use in this simulator, not cleared to republish the mesh on a store.
