#!/usr/bin/env bash
# Builds and runs the firmware logic tests on a PC (g++ required; internet needed once for 3 libraries).
# These tests do NOT need an ESP32. They compile the real sketch with the display / Wi-Fi / FreeRTOS replaced
# by stubs. They do not exercise real HTTP, the real display, or real hardware pins.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; FW="$HERE/../OASYS-ESP32-TFT"; B="$HERE/build"
mkdir -p "$B/out" "$B/lib"
if [ ! -f "$B/lib/ArduinoJson.h" ]; then curl -fsSL -o "$B/lib/ArduinoJson.h" https://github.com/bblanchon/ArduinoJson/releases/download/v7.2.0/ArduinoJson-v7.2.0.h; fi
if [ ! -d "$B/lib/qr" ];  then mkdir -p "$B/lib/qr";  curl -fsSL https://codeload.github.com/ricmoo/QRCode/tar.gz/refs/heads/master | tar xz -C "$B/lib/qr" --strip-components=1; fi
if [ ! -d "$B/lib/gfx" ]; then mkdir -p "$B/lib/gfx"; curl -fsSL https://codeload.github.com/adafruit/Adafruit-GFX-Library/tar.gz/refs/heads/master | tar xz -C "$B/lib/gfx" --strip-components=1; fi
# sketch copy with a NON-placeholder config (the shipped oasys_config.h intentionally has placeholders)
rm -rf "$B/sketch_cfg"; mkdir -p "$B/sketch_cfg"; cp "$FW"/* "$B/sketch_cfg/"
sed -i 's/"YOUR_WIFI_SSID"/"TestNet"/; s/"PASTE_THE_ESP32_DEVICE_KEY_HERE"/"0123456789abcdef0123456789abcdef"/' "$B/sketch_cfg/oasys_config.h"
gcc -c -O1 -o "$B/qrcode.o" "$B/lib/qr/src/qrcode.c" -I"$B/lib/qr/src"
CXX="g++ -std=gnu++17 -Wno-cpp"
INC_CORE="-I$B/lib -I$FW"
echo "### 1. protocol / state-machine unit tests";  $CXX -Wall -Wextra $INC_CORE -o "$B/test_protocol" "$HERE/test_protocol.cpp" 2>&1 | grep -v ArduinoJson.h | grep -E "error" || true; "$B/test_protocol" | grep -E "FAIL|passed"
INC_SK="-DESP32 -I$HERE/stubs2 -I$HERE/tftstub -I$B/lib/gfx/src -I$B/lib/qr/src -I$B/lib"
echo "### 2. real sketch driven through scenarios";  $CXX $INC_SK -I"$B/sketch_cfg" -DFX_DIR="\"$HERE/fixtures/\"" -c -x c++ "$HERE/test_sketch.cpp" -o "$B/test_sketch.o"; g++ "$B/test_sketch.o" "$B/qrcode.o" -o "$B/test_sketch"; (cd "$B" && ./test_sketch | grep -E "FAIL|passed")
echo "### 3. placeholder config fails safe";         $CXX $INC_SK -I"$FW" -c -x c++ "$HERE/test_placeholder.cpp" -o "$B/test_placeholder.o"; g++ "$B/test_placeholder.o" "$B/qrcode.o" -o "$B/test_placeholder"; (cd "$B" && ./test_placeholder)
echo "### 4. QR matrices decode to the exact payload"
$CXX $INC_CORE -I"$B/lib/qr/src" -o "$B/qrgen" "$HERE/qrgen.cpp" "$B/qrcode.o"
if python3 -c "import cv2, numpy" 2>/dev/null; then (cd "$B" && python3 "$HERE/decode_qr.py"); else echo "(skipped: pip install opencv-python-headless numpy to run the QR decode check)"; fi
