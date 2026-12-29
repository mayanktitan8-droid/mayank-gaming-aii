#!/usr/bin/env bash
set -euo pipefail

SDK=/opt/android-sdk
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
OUT="build-cli"

rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex"

# 1. Link manifest & assets with aapt2
"$BT/aapt2" link \
  --manifest app/src/main/AndroidManifest.xml \
  -I "$PLATFORM" \
  -A app/src/main/assets \
  --min-sdk-version 26 \
  --target-sdk-version 35 \
  --version-code 1 \
  --version-name "1.0.0" \
  -o "$OUT/unsigned.apk"

# 2. Compile Java source
javac -source 17 -target 17 -cp "$PLATFORM" -d "$OUT/classes" \
  app/src/main/java/com/apexhorizon/racing/MainActivity.java

# 3. Convert to DEX
"$BT/d8" --lib "$PLATFORM" --min-api 26 --output "$OUT/dex" \
  $(find "$OUT/classes" -name "*.class")

# 4. Add classes.dex to APK
(cd "$OUT/dex" && zip -q ../unsigned.apk classes.dex)

# 5. Zipalign
"$BT/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

# 6. Generate debug keystore if missing & sign APK
if [ ! -f "$OUT/debug.keystore" ]; then
  keytool -genkeypair -v -keystore "$OUT/debug.keystore" \
    -storepass android -alias androiddebugkey -keypass android \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Android Debug,O=Android,C=US" >/dev/null 2>&1
fi

"$BT/apksigner" sign --ks "$OUT/debug.keystore" --ks-pass pass:android \
  --key-pass pass:android --out "$OUT/ApexHorizon3D-debug.apk" "$OUT/aligned.apk"

"$BT/apksigner" verify "$OUT/ApexHorizon3D-debug.apk"
ls -lh "$OUT/ApexHorizon3D-debug.apk"
