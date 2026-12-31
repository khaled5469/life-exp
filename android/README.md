# LIFE EXP Android alpha

This wrapper packages the same LIFE EXP HTML, CSS, JavaScript and icon assets inside an Android APK. It does not fetch the app from GitHub at startup. A stable local HTTPS-style origin serves assets from the package, so finance, calendar, health and profile data work locally without a network connection. Remote GIF covers still require network access.

Android 8.0 (API 26) or newer with an up-to-date Android System WebView is required. The package ID is `com.aesterisk.lifeexp`. Android's document picker handles JSON/CSV exports and imported files without broad storage permissions. The app launches an external camera app for profile photos when available.

The web PWA and APK have separate storage. Use **Settings → Save Data** on the PWA and import the JSON in the APK after creating a local login. The PIN and login session are not moved. Keep the save file private.

## Build a signed APK

Install Android SDK Platform 35, Build Tools 35.0.1, a Java JDK (or Eclipse Java Compiler), and zip. Set the SDK path and paths to the private signing keystore and password file, then build:

```sh
export ANDROID_SDK_ROOT=/path/to/android-sdk
export LIFE_EXP_KEYSTORE=/private/location/life-exp.p12
export LIFE_EXP_KEYSTORE_PASSWORD_FILE=/private/location/key.password
bash android/build.sh
```

If the compiler is not a JDK, set `ECJ_JAR`. Override `ANDROID_BUILD_TOOLS` if the SDK's build-tools directory differs. The build number in Settings supplies the Android version code. The script compiles, aligns, signs and verifies the APK; its default output directory is `android/out/`.

**Do not commit the private signing key or password, personal backup files, or generated APKs.** The same key and package ID are required for in-place APK updates. Save a full data backup before an alpha upgrade. This is a direct-install alpha, not a Play Store listing.

Native file-picker, camera and install behaviour still need an Android device smoke test; browser regression tests and APK signature/package verification are separate checks.
