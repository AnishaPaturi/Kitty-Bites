# Kitty Bites — Native Android & iOS Build and Widget Guide

This guide covers building, signing, installing, and troubleshooting the native Capacitor Android & iOS applications and all **eight native home-screen widgets** (`W01`–`W08`).

## 1. Architecture Overview

- **Web & PWA (`src/`, `dist/`)**: React 19 + Vite 6 application deployed to Vercel with `public/sw.js` and `public/manifest.json` preserved.
- **Capacitor Shell (`capacitor.config.json`)**: Packages the locally bundled `dist/` production output inside `android/` and `ios/` (`appId: com.anishapaturi.kittybites`).
- **Shared Widget Data Engine (`src/widgets/widgetDataEngine.js`)**:
  - Reuses `summarizeLogsNutrition`, `scaleNutrition`, `inferDayMode`, and `formatDateKey` so widget totals and coverage match the app.
  - Produces a schema-versioned (`schemaVersion: 1`) JSON snapshot with unknown values kept as `null` (never fabricated `0`), unconfigured goals omitting percentages, optional privacy masking (`hide_widget_nutrition`), and zero auth tokens or emails.
- **Native Bridge (`src/widgets/widgetBridge.js`)**:
  - Android (`KittyWidgetsPlugin.kt`): Atomically writes `kitty_widget_snapshot.json` in private `context.filesDir` (`tmp` → `renameTo`) and refreshes all 8 `AppWidgetProvider`s + schedules hourly `WidgetRefreshWorker` rollover checks.
  - iOS (`KittyWidgetsPlugin.swift`): Atomically writes `kitty_widget_snapshot.json` into the shared App Group container (`group.com.anishapaturi.kittybites`) and calls `WidgetCenter.shared.reloadAllTimelines()`.
- **Deep Links (`src/widgets/deepLinks.js`)**:
  - Supports `kittybites://home`, `kittybites://nutrition`, `kittybites://diary?meal=...&openModal=1`, `kittybites://planner?date=YYYY-MM-DD`, `kittybites://planner?date=YYYY-MM-DD&slot=...&consumePlanId=...`, `kittybites://history`, `kittybites://kitty`, and `kittybites://auth-callback`.

## 2. Supabase Concurrency Migration (`005` & `006`)

Before enabling multi-device / widget-initiated meal consumption in production Supabase, run:
1. `supabase/migrations/005_widget_sync_and_concurrency.sql` — adds the `SECURITY INVOKER` RPC `public.kb_mark_plan_consumed(uuid, integer, jsonb)` enforcing `auth.uid()` ownership, optimistic `version` checks, and `idempotency_key` deduplication.
2. Rollback (if ever needed): `supabase/migrations/006_rollback_widget_sync.sql`.

*(Do not run production migrations without verifying against a staging Supabase project first.)*

## 3. Android Build & Direct APK Installation

### Prerequisites
- Node.js 20+ (`npm install`)
- Android Studio / Android SDK (`compileSdk 35`, `minSdk 23`, `targetSdk 35`)
- JDK 21 (Android Studio's bundled JBR works out of the box)

### Build Debug APK
```bash
npm run cap:android
# In PowerShell (pointing JAVA_HOME to Android Studio JBR if system java is different):
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
cd android
.\gradlew.bat testDebugUnitTest assembleDebug
```
Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`

### Install Directly on an Android Device
1. Enable **Developer options** → **USB debugging** on your Android phone, or transfer `app-debug.apk` directly to the phone and tap to install (**Install unknown apps** allowed).
2. Via ADB:
   ```bash
   adb install -r android/app/build/outputs/apk/debug/app-debug.apk
   ```

### Release Signing (Self-Hosted / Direct Distribution)
Never commit `.jks` or `.keystore` files or passwords to Git.
1. Generate a local keystore outside the repository:
   ```bash
   keytool -genkey -v -keystore ~/kitty-bites-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias kittybites
   ```
2. Configure `signingConfigs.release` via local environment variables or an untracked `keystore.properties` file, then run `.\gradlew.bat assembleRelease`.

### Adding Widgets on Android
1. Long-press an empty space on your Android home screen → tap **Widgets**.
2. Scroll to **Kitty Bites** and choose any of the 8 widgets:
   - **Daily Nutrition** (resizable 2×2, 4×2, 4×4)
   - **Protein Tracker** (resizable 2×2, 4×2)
   - **Today's Meals** (resizable 2×2, 4×2, 4×4)
   - **Quick Food Log** (4×2)
   - **Next Planned Meal** (4×2)
   - **7-Day History** (4×2, 4×4)
   - **Kitty Companion** (2×2, 4×2)
   - **Weekly Planner** (4×2, 4×4)
3. Drag onto the home screen and resize to switch between compact, medium, and expanded layouts.

## 4. iOS Build, Entitlements & Distribution Notes

### Environment Requirements
- **macOS** with **Xcode 15+** (or 16+) and **CocoaPods** (`sudo gem install cocoapods`).
- Windows and Linux cannot compile or sign iOS `.ipa` binaries (`xcodebuild` is macOS-only).

### Build Steps on macOS
```bash
npm run cap:ios
cd ios/App
pod install
open App.xcworkspace
```
In Xcode:
1. Select the **App** target → **Signing & Capabilities**:
   - Set your **Team**.
   - Verify **App Groups** contains `group.com.anishapaturi.kittybites`.
2. Select the **KittyBitesWidgetsExtension** target → **Signing & Capabilities**:
   - Set the **same Team**.
   - Verify Bundle Identifier is `com.anishapaturi.kittybites.widgets`.
   - Verify **App Groups** contains `group.com.anishapaturi.kittybites`.
3. Select a physical iPhone/iPad or iOS Simulator and press **Run (⌘R)**.

### Signing & Sideloading Notes (Apple Developer Account vs. AltStore / Free Account)
- **Paid Apple Developer Program ($99/year)**: Supports App Group provisioning (`group.com.anishapaturi.kittybites`) across both `App` and `KittyBitesWidgetsExtension` for Development, Ad-Hoc `.ipa`, or TestFlight distribution.
- **Free Apple ID / AltStore / SideStore**: Free Personal Team provisioning allows 7-day sideloading of the main app, **but Apple restricts custom App Group provisioning on free Personal Teams**; without verified App Group provisioning for both bundle IDs, `KittyBitesWidgetsExtension` cannot read the shared container written by the main app. Use a paid Apple Developer Team whenever deploying WidgetKit + App Groups to a physical iPhone.

### Adding Widgets on iOS
1. Long-press the iPhone or iPad Home Screen until icons jiggle → tap **Edit** → **Add Widget** (or **+**).
2. Search **Kitty Bites**.
3. Swipe between the 8 widgets and their **Small**, **Medium**, and **Large** variants, then tap **Add Widget**.

## 5. Troubleshooting
- **Widgets show "Sign in to Kitty Bites" after logging in**: Open the app once so `publishWidgetSnapshot` writes the initial snapshot; verify App Group IDs match on iOS.
- **Totals reset at midnight / appear stale offline**: Widgets detect local calendar date changes automatically and show `New day` or `Offline` instead of carrying yesterday's totals forward. Open the app when back online to sync.
- **Windows Gradle error with Oracle `javapath`**: Point `JAVA_HOME` to Android Studio's JBR (`C:\Program Files\Android\Android Studio\jbr`).
