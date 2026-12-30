#!/usr/bin/env bash
# Gera o executável do PC (dist/SimuladorDrone.exe) e o app do Android (dist/SimuladorDrone.apk).
# Uso (Git Bash):  bash empacotar/gerar.sh [exe|apk]   (sem nada = os dois)
set -e
cd "$(dirname "$0")"
RAIZ="$(cd .. && pwd)"
DIST="$RAIZ/dist"
mkdir -p "$DIST"
QUAL="${1:-tudo}"
# versão: a do jogo (js/versao.js, a mesma do botão "Atualizar")
VN="$(sed -n "s/.*n: \([0-9]*\).*/\1/p" "$RAIZ/js/versao.js")"; VNOME="$(sed -n "s/.*nome: '\([^']*\)'.*/\1/p" "$RAIZ/js/versao.js")"

copiar_jogo() { # $1 = pasta de destino
  rm -rf "$1"; mkdir -p "$1"
  cp "$RAIZ/index.html" "$1/"
  cp -r "$RAIZ/js" "$1/"
  cp "$RAIZ/empacotar/icon.png" "$1/"
}

if [ "$QUAL" = "tudo" ] || [ "$QUAL" = "exe" ]; then
  echo "== Executável do PC =="
  copiar_jogo desktop/app
  cp icon.png desktop/icon.png
  (cd desktop && npx electron-builder --win portable --publish never -c.extraMetadata.version="$VNOME.0")
  echo "OK: $DIST/SimuladorDrone.exe"
fi

if [ "$QUAL" = "tudo" ] || [ "$QUAL" = "apk" ]; then
  echo "== App do Android =="
  # ferramentas: JDK em jdk/, build-tools em bt/, plataforma em pf/ (ANDROID_BUILD ou a pasta do usuário)
  SDK="${ANDROID_BUILD:-}"; for d in "$HOME/AndroidBuild" /c/Users/john/AndroidBuild; do [ -z "$SDK" ] && [ -d "$d" ] && SDK="$d"; done
  export JAVA_HOME="$(ls -d "$SDK"/jdk/jdk-* | head -1)"
  export PATH="$JAVA_HOME/bin:$PATH"
  BT="$(ls -d "$SDK"/bt/android-* | head -1)"
  PF="$(ls -d "$SDK"/pf/android-* | head -1)/android.jar"
  cd android
  rm -rf build; mkdir -p build/gen build/classes build/assets
  copiar_jogo build/assets/www
  cp ../icon.png res/drawable-nodpi/icon.png
  "$BT/aapt2" compile --dir res -o build/res.zip
  "$BT/aapt2" link -o build/base.apk -I "$PF" --manifest AndroidManifest.xml build/res.zip --java build/gen -A build/assets \
    --min-sdk-version 24 --target-sdk-version 36 --version-code "$VN" --version-name "$VNOME"
  javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$PF" -d build/classes \
    build/gen/br/john/simuladordrone/R.java src/br/john/simuladordrone/MainActivity.java
  java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 24 --lib "$PF" --output build build/classes/br/john/simuladordrone/*.class
  python -c "import zipfile,shutil;shutil.copy('build/base.apk','build/unsigned.apk');z=zipfile.ZipFile('build/unsigned.apk','a',zipfile.ZIP_DEFLATED);z.write('build/classes.dex','classes.dex');z.close()"
  "$BT/zipalign" -p -f 4 build/unsigned.apk build/aligned.apk
  if [ ! -f chave.jks ]; then
    keytool -genkeypair -keystore chave.jks -alias simdrone -keyalg RSA -keysize 2048 -validity 10000 \
      -storepass simdrone123 -keypass simdrone123 -dname "CN=Simulador de Drone, O=Pessoal, C=BR"
  fi
  java -jar "$BT/lib/apksigner.jar" sign --v4-signing-enabled false --ks chave.jks --ks-pass pass:simdrone123 --key-pass pass:simdrone123 --out "$DIST/SimuladorDrone.apk" build/aligned.apk
  java -jar "$BT/lib/apksigner.jar" verify "$DIST/SimuladorDrone.apk"
  echo "OK: $DIST/SimuladorDrone.apk"
fi
