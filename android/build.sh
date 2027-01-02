#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${ANDROID_SDK_ROOT:?Set ANDROID_SDK_ROOT to your Android SDK directory}"
BT="${ANDROID_BUILD_TOOLS:-$ANDROID_SDK_ROOT/build-tools/35.0.1}"
PLATFORM="${ANDROID_PLATFORM_JAR:-$ANDROID_SDK_ROOT/platforms/android-35/android.jar}"
: "${LIFE_EXP_KEYSTORE:?Set LIFE_EXP_KEYSTORE to your private signing keystore}"
: "${LIFE_EXP_KEYSTORE_PASSWORD_FILE:?Set LIFE_EXP_KEYSTORE_PASSWORD_FILE to a private password file}"
KEY_ALIAS="${LIFE_EXP_KEY_ALIAS:-life-exp}"
OUT="${LIFE_EXP_ANDROID_OUT:-$ROOT/android/out}"
mkdir -p "$OUT"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/assets/assets/icons" "$WORK/res/drawable-nodpi" "$WORK/classes" "$WORK/dex"
cp "$ROOT/index.html" "$ROOT/manifest.json" "$ROOT/service-worker.js" "$WORK/assets/"
cp "$ROOT"/assets/icons/icon-{192,512}.png "$ROOT/assets/icons/icon.svg" "$WORK/assets/assets/icons/"
cp "$ROOT/assets/receipt.js" "$ROOT/assets/exercises.js" "$ROOT"/assets/{app.css,core.js,health.js,wearable.js,watch-transfer.js,finance-state.js,calendar-eva.js,finance.js,data.js,profile.js,eva-learning.js,eva-development.js,location-core.js,location-capture.js,location-diary.js,location-route.js,ui.js} "$WORK/assets/assets/"
cp -R "$ROOT/assets/ocr" "$WORK/assets/assets/"
cp "$ROOT/assets/statement-pdf.mjs" "$WORK/assets/assets/"
cp -R "$ROOT/assets/pdf" "$WORK/assets/assets/"
mkdir -p "$WORK/assets/docs"
cp "$ROOT/docs/third-party-aolon-cyberpunk-license.txt" "$WORK/assets/docs/"
cp "$ROOT/assets/icons/icon-192.png" "$WORK/res/drawable-nodpi/life_exp_icon.png"
BUILD="$(grep -oE 'Build Number · A[0-9]+' "$ROOT/index.html" | head -1 | awk '{print $NF}')"
VERSION_CODE="${LIFE_EXP_VERSION_CODE:-${BUILD:18}}"
VERSION_NAME="${LIFE_EXP_VERSION_NAME:-1.0-alpha.$VERSION_CODE}"
if ! [[ "$VERSION_CODE" =~ ^[0-9]+$ ]]; then echo "Invalid version code"; exit 1; fi
"$BT/aapt2" compile --dir "$WORK/res" -o "$WORK/res.zip"
"$BT/aapt2" link -o "$WORK/unsigned.apk" -I "$PLATFORM" --manifest "$ROOT/android/AndroidManifest.xml" \
  -A "$WORK/assets" --min-sdk-version 26 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" "$WORK/res.zip"
mapfile -t JAVA_SOURCES < <(find "$ROOT/android/src" -name '*.java' -type f)
if command -v javac >/dev/null; then
  javac -source 8 -target 8 -encoding UTF-8 -bootclasspath "$PLATFORM" -d "$WORK/classes" "${JAVA_SOURCES[@]}"
else
  : "${ECJ_JAR:?Install a JDK or set ECJ_JAR to Eclipse Java Compiler}"
  java -jar "$ECJ_JAR" -1.8 -encoding UTF-8 -proc:none -bootclasspath "$PLATFORM" -d "$WORK/classes" "${JAVA_SOURCES[@]}"
fi
mapfile -t CLASSES < <(find "$WORK/classes" -name '*.class' -type f)
"$BT/d8" --lib "$PLATFORM" --min-api 26 --output "$WORK/dex" "${CLASSES[@]}"
(cd "$WORK/dex" && zip -q -X "$WORK/unsigned.apk" classes.dex)
"$BT/zipalign" -f 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
APK="$OUT/LIFE-EXP-alpha-$VERSION_CODE.apk"
cp "$LIFE_EXP_KEYSTORE_PASSWORD_FILE" "$WORK/key.password"
chmod 600 "$WORK/key.password"
"$BT/apksigner" sign --ks "$LIFE_EXP_KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "file:$LIFE_EXP_KEYSTORE_PASSWORD_FILE" --key-pass "file:$WORK/key.password" \
  --out "$APK" "$WORK/aligned.apk"
"$BT/apksigner" verify --verbose "$APK"
"$BT/zipalign" -c 4 "$APK"
echo "APK: $APK"
