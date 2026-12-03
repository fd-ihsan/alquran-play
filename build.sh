#!/usr/bin/env bash
# Membangun APK Al Qur'an Play (dijalankan oleh GitHub Actions).
# Variabel wajib: VERSION (mis. 1.0.0), CODE (angka naik tiap build), SIGNING_PASSWORD (min. 12 karakter)
set -euo pipefail

: "${VERSION:?VERSION belum diisi}"
: "${CODE:?CODE belum diisi}"
SIGNING_PASSWORD="${SIGNING_PASSWORD:-}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "GAGAL: format versi harus seperti 1.0.0"; exit 1; }
[[ "$CODE" =~ ^[0-9]+$ ]] || { echo "GAGAL: CODE harus angka"; exit 1; }
if [ "${#SIGNING_PASSWORD}" -lt 12 ]; then
  echo "GAGAL: secret SIGNING_PASSWORD belum diisi atau kurang dari 12 karakter."
  echo "Buka Settings > Secrets and variables > Actions > New repository secret."
  exit 1
fi
export SIGNING_PASSWORD

echo "== 1. Menyiapkan isi aplikasi (www) =="
rm -rf www && mkdir -p www/data www/fonts
cp index.html www/index.html
node build-data.mjs www/data/juz30.json
printf '{"version":"%s","code":%s}\n' "$VERSION" "$CODE" > www/version.json

get_font() { curl -fsSL --retry 3 -o www/fonts/AmiriQuran.ttf "$1" && [ "$(stat -c%s www/fonts/AmiriQuran.ttf)" -gt 50000 ]; }
get_font "https://mirrors.ctan.org/fonts/amiri/AmiriQuran.ttf" \
  || get_font "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/amiriquran/AmiriQuran-Regular.ttf" \
  || { rm -f www/fonts/AmiriQuran.ttf; echo "PERINGATAN: font Amiri Quran gagal diunduh; aplikasi akan memakai font bawaan HP."; }

echo "== 2. Proyek Android (Capacitor) =="
npm install --no-audit --no-fund
npx cap add android
npx cap sync android

echo "== 3. Ikon & layar pembuka =="
IM="$(command -v magick || command -v convert || true)"
if [ -z "$IM" ]; then sudo apt-get update -qq && sudo apt-get install -y -qq imagemagick; IM="$(command -v convert)"; fi
RES=android/app/src/main/res
declare -A LEG=([mdpi]=48 [hdpi]=72 [xhdpi]=96 [xxhdpi]=144 [xxxhdpi]=192)
declare -A FG=([mdpi]=108 [hdpi]=162 [xhdpi]=216 [xxhdpi]=324 [xxxhdpi]=432)
for d in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  mkdir -p "$RES/mipmap-$d"
  "$IM" icon.png -resize "${LEG[$d]}x${LEG[$d]}" "$RES/mipmap-$d/ic_launcher.png"
  cp "$RES/mipmap-$d/ic_launcher.png" "$RES/mipmap-$d/ic_launcher_round.png"
  "$IM" icon-fg.png -resize "${FG[$d]}x${FG[$d]}" "$RES/mipmap-$d/ic_launcher_foreground.png"
done
mkdir -p "$RES/values" "$RES/mipmap-anydpi-v26"
cat > "$RES/values/ic_launcher_background.xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#A9D3F5</color>
</resources>
XML
for n in ic_launcher ic_launcher_round; do
cat > "$RES/mipmap-anydpi-v26/$n.xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
XML
done
# layar pembuka bawaan Capacitor diganti warna langit polos
find "$RES" -name 'splash*.png' -print0 | while IFS= read -r -d '' f; do "$IM" -size 1x1 'xc:#A9D3F5' "$f"; done

echo "== 4. Nomor versi =="
GR=android/app/build.gradle
sed -i -E "s/versionCode [0-9]+/versionCode $CODE/; s/versionName \"[^\"]*\"/versionName \"$VERSION\"/" "$GR"
grep -nE "versionCode|versionName" "$GR"

echo "== 5. Membangun APK =="
chmod +x android/gradlew
(cd android && ./gradlew --no-daemon assembleRelease)
UNSIGNED="$(ls android/app/build/outputs/apk/release/*.apk | head -n1)"

echo "== 6. Tanda tangan =="
if [ -f release.keystore.enc ]; then
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in release.keystore.enc -out release.keystore -pass env:SIGNING_PASSWORD \
    || { echo "GAGAL: SIGNING_PASSWORD tidak cocok dengan kunci yang tersimpan."; exit 1; }
else
  echo "Membuat kunci tanda tangan baru (sekali saja)."
  keytool -genkeypair -keystore release.keystore -alias alquranplay -keyalg RSA -keysize 2048 -validity 36500 \
    -storepass "$SIGNING_PASSWORD" -keypass "$SIGNING_PASSWORD" -dname "CN=Al Quran Play, O=Keluarga, C=ID"
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in release.keystore -out release.keystore.enc -pass env:SIGNING_PASSWORD
fi
BT="$(ls -d "${ANDROID_HOME:-$ANDROID_SDK_ROOT}"/build-tools/* | sort -V | tail -n1)"
"$BT/zipalign" -f -p 4 "$UNSIGNED" aligned.apk
OUTAPK="AlQuranPlay-$VERSION.apk"
"$BT/apksigner" sign --ks release.keystore --ks-key-alias alquranplay \
  --ks-pass env:SIGNING_PASSWORD --key-pass env:SIGNING_PASSWORD --out "$OUTAPK" aligned.apk
"$BT/apksigner" verify --print-certs "$OUTAPK" | head -n3
rm -f release.keystore aligned.apk
echo "SELESAI: $OUTAPK"
