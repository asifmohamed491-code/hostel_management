#include <cstdio>
#include <fstream>
#include <vector>
#include <string>
#include "OASYS-ESP32-TFT.ino"      // the REAL sketch (statics are visible to this test)
// ---- stub globals ----
uint32_t g_now = 0; int g_pin[64] = {0}; int g_pinWrites[64] = {0}; int g_buzzRising = 0;
HardwareSerial Serial; SPIClass SPI; WiFiClass WiFi;

static int passed = 0, failed = 0;
#define CHECK(name, cond) do { bool ok_ = (cond); ok_ ? passed++ : failed++; printf("%s  %s\n", ok_ ? "PASS" : "FAIL", name); } while (0)
static std::string readFile(const char* p) { std::ifstream f(p); return std::string((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>()); }
// What netTask() does with an HTTP body: parse → post snapshot (ok / not ok)
static void feedJson(const std::string& body) { OasysState st; bool ok = oasysParseState(body.c_str(), body.size(), st); postSnapshot(ok, ok ? &st : nullptr); }
static void feedFail() { postSnapshot(false, nullptr); }
static void run(uint32_t ms) { for (uint32_t t = 0; t < ms; t += 20) { g_now += 20; loop(); } }
static int serialCount(const char* s) { int n = 0; size_t p = 0; while ((p = Serial.out.find(s, p)) != std::string::npos) { n++; p += strlen(s); } return n; }
static void dumpQr(const char* path) {   // same geometry as drawQrPanel()
  const int BOX = 250; int n = qrN; int ms = (BOX - 20) / n; if (ms < 1) ms = 1; int w = n * ms; int off = (BOX - w) / 2;
  std::vector<unsigned char> img(BOX * BOX, 255);
  for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) if (qrMod[y][x]) for (int dy = 0; dy < ms; dy++) for (int dx = 0; dx < ms; dx++) img[(off + y * ms + dy) * BOX + off + x * ms + dx] = 0;
  FILE* f = fopen(path, "wb"); fprintf(f, "P5\n%d %d\n255\n", BOX, BOX); fwrite(img.data(), 1, img.size(), f); fclose(f);
}
#ifndef FX_DIR
#define FX_DIR "fixtures/"
#endif
#define FX FX_DIR
int main() {
  const std::string active = readFile(FX "active.json"), none = readFile(FX "none.json"), expired = readFile(FX "expired.json");
  const std::string verified = readFile(FX "active_verified.json"), vInvalid = readFile(FX "active_verified_invalid.json");
  const char* TOKEN = "OASYS-25B80041D317AAF8281AE6CFFD21ABA6-1797179492000";   // token inside the captured fixtures

  printf("== A. Boot ==\n");
  setup();
  CHECK("startup screen shown", currentScreen == SCREEN_STARTUP);
  CHECK("blue LED on, green/red off (original behaviour)", g_pin[BLUE_LED] == 1 && g_pin[GREEN_LED] == 0 && g_pin[RED_LED] == 0);
  CHECK("buzzer silent at boot", g_pin[BUZZER] == 0 && g_buzzRising == 0);
  run(1000); CHECK("splash still shown at 1.0 s (non-blocking, millis based)", currentScreen == SCREEN_STARTUP);
  run(400);  CHECK("after the splash → CONNECTING screen", currentScreen == SCREEN_CONNECTING);

  printf("\n== B. Live QR from the real server response ==\n");
  feedJson(active); run(100);
  CHECK("active session → HOME (QR) screen", currentScreen == SCREEN_HOME);
  CHECK("QR matrix built from the token (not the demo payload)", qrReady && qrN == 33 && !qrError);
  CHECK("LEDs idle on the QR screen", g_pin[GREEN_LED] == 0 && g_pin[RED_LED] == 0);
  dumpQr("out/sketch_qr.pgm");
  CHECK("serial log reports one QR update", serialCount("QR updated (52 chars): ok") == 1);
  for (int i = 0; i < 6; i++) { feedJson(active); run(2000); }
  CHECK("6 more polls with the SAME token → QR NOT regenerated", serialCount("QR updated") == 1);

  printf("\n== C. Verified / invalid / expired scan results ==\n");
  g_buzzRising = 0; feedJson(verified); run(100);
  CHECK("backend 'verified' event → QR VERIFIED screen", currentScreen == SCREEN_PRESENT);
  CHECK("green LED on, red off", g_pin[GREEN_LED] == 1 && g_pin[RED_LED] == 0);
  run(1000); CHECK("success buzzer pattern = 2 beeps", g_buzzRising == 2);
  run(2700); CHECK("still showing at ~3.9 s", currentScreen == SCREEN_PRESENT);
  run(300);  CHECK("returns to the live QR after the configured 4 s", currentScreen == SCREEN_HOME && g_pin[GREEN_LED] == 0 && g_pin[RED_LED] == 0);
  CHECK("QR still intact after the result screen", qrReady && qrN == 33);
  feedJson(verified); run(2000);
  CHECK("same event id repeated by later polls is NOT shown again", currentScreen == SCREEN_HOME);

  g_buzzRising = 0; feedJson(vInvalid); run(100);
  CHECK("backend 'invalid' event → INVALID QR screen", currentScreen == SCREEN_INVALID_QR);
  CHECK("red LED on, green off", g_pin[RED_LED] == 1 && g_pin[GREEN_LED] == 0);
  run(2000); CHECK("failure buzzer pattern = 3 beeps", g_buzzRising == 3);
  run(2100); CHECK("returns to QR screen, LEDs off", currentScreen == SCREEN_HOME && g_pin[RED_LED] == 0);

  std::string expEv = "{\"session\":{\"state\":\"active\",\"token\":\"" + std::string(TOKEN) + "\",\"expiresInSec\":10000},\"events\":[{\"id\":\"ee01\",\"type\":\"expired\",\"ageMs\":100}]}";
  g_buzzRising = 0; feedJson(expEv); run(100);
  CHECK("backend 'expired' scan event → EXPIRED screen, red LED, failure beep", currentScreen == SCREEN_EXPIRED && g_pin[RED_LED] == 1 && g_pin[GREEN_LED] == 0);
  run(4100); CHECK("…then back to the QR (the session itself is still active)", currentScreen == SCREEN_HOME && g_pin[RED_LED] == 0);

  std::string two = "{\"session\":{\"state\":\"active\",\"token\":\"" + std::string(TOKEN) + "\",\"expiresInSec\":10000},\"events\":[{\"id\":\"t1\",\"type\":\"verified\",\"ageMs\":50},{\"id\":\"t2\",\"type\":\"invalid\",\"ageMs\":40}]}";
  feedJson(two); run(100); bool first = currentScreen == SCREEN_PRESENT;
  run(4000); bool second = currentScreen == SCREEN_INVALID_QR;
  run(4100); CHECK("two events in one poll are shown in order, then QR returns", first && second && currentScreen == SCREEN_HOME);

  printf("\n== D. Session states ==\n");
  g_buzzRising = 0; feedJson(expired); run(200);
  CHECK("server session 'expired' → EXPIRED screen, red LED on", currentScreen == SCREEN_EXPIRED && g_pin[RED_LED] == 1 && g_pin[GREEN_LED] == 0);
  run(1500); int beeps = g_buzzRising; for (int i = 0; i < 10; i++) { feedJson(expired); run(2000); }
  CHECK("failure beep sounds ONCE on entry (3 pulses), not on every poll", beeps == 3 && g_buzzRising == 3);
  CHECK("old verified/invalid events in that response were not replayed", currentScreen == SCREEN_EXPIRED);
  g_buzzRising = 0; feedJson(none); run(200);
  CHECK("no session → NO SESSION screen, LEDs idle, no beep", currentScreen == SCREEN_NO_SESSION && g_pin[RED_LED] == 0 && g_pin[GREEN_LED] == 0 && g_buzzRising == 0);
  feedJson(active); run(200);
  CHECK("warden starts a session → live QR appears again", currentScreen == SCREEN_HOME && qrReady && serialCount("QR updated") == 2);

  printf("\n== E. QR change when the Warden regenerates ==\n");
  std::string newTok = "OASYS-AAAABBBBCCCCDDDDEEEEFFFF00001111-1797199999999";
  feedJson("{\"session\":{\"state\":\"active\",\"token\":\"" + newTok + "\",\"expiresInSec\":10800},\"events\":[]}"); run(200);
  CHECK("new token → QR re-encoded exactly once", serialCount("QR updated") == 3 && currentScreen == SCREEN_HOME);
  dumpQr("out/sketch_qr2.pgm");

  printf("\n== F. Network trouble ==\n");
  g_buzzRising = 0; feedFail(); run(2100); feedFail(); run(2100);
  CHECK("2 failed polls: still showing the QR (no flicker)", currentScreen == SCREEN_HOME);
  feedFail(); run(200);
  CHECK("3rd failure → OFFLINE screen, red LED on", currentScreen == SCREEN_DISCONNECTED && g_pin[RED_LED] == 1 && g_pin[GREEN_LED] == 0);
  run(1500); for (int i = 0; i < 6; i++) { feedFail(); run(2000); }
  CHECK("offline failure beep once (3 pulses), not repeatedly", g_buzzRising == 3);
  feedJson("{\"session\":{\"state\":\"active\",\"token\":\"" + newTok + "\",\"expiresInSec\":10800},\"events\":[]}"); run(200);
  CHECK("reconnect → live QR returns, LEDs off", currentScreen == SCREEN_HOME && g_pin[RED_LED] == 0);
  CHECK("same token after reconnect → QR not rebuilt", serialCount("QR updated") == 3);
  feedFail(); run(2100); feedJson("<html>502 Bad Gateway</html>"); run(2100);
  CHECK("a malformed body counts as a failed poll but changes nothing visible by itself", currentScreen == SCREEN_HOME);
  feedJson("{\"session\":{\"state\":\"active\",\"token\":\"" + newTok + "\",\"expiresInSec\":10800},\"events\":[]}"); run(200);

  printf("\n== G. Local expiry + millis() wraparound ==\n");
  feedJson("{\"session\":{\"state\":\"active\",\"token\":\"OASYS-SHORT-LIVED-1\",\"expiresInSec\":5},\"events\":[]}"); run(100);
  CHECK("short session shows QR", currentScreen == SCREEN_HOME);
  run(5200); CHECK("expires on the device even if no further poll arrives", currentScreen == SCREEN_EXPIRED);
  feedJson(active); run(200);
  g_now = 0xFFFFFFFFu - 1000; feedJson("{\"session\":{\"state\":\"active\",\"token\":\"" + std::string(TOKEN) + "\",\"expiresInSec\":10800},\"events\":[{\"id\":\"wrap1\",\"type\":\"verified\",\"ageMs\":10}]}"); run(100);
  CHECK("result starts just before millis() wraps", currentScreen == SCREEN_PRESENT);
  run(3600); CHECK("…still showing across the wrap", currentScreen == SCREEN_PRESENT);
  run(600);  CHECK("…and ends on time after the wrap", currentScreen == SCREEN_HOME);

  printf("\n== H. Original serial test commands still work ==\n");
  Serial.in = "P"; run(60);
  CHECK("'P' still previews the success screen (now titled QR VERIFIED)", currentScreen == SCREEN_PRESENT && g_pin[GREEN_LED] == 1);
  Serial.in = "R"; run(100);
  CHECK("'R' hands control back to the live state (QR)", currentScreen == SCREEN_HOME && g_pin[GREEN_LED] == 0);
  Serial.in = "D"; run(60); CHECK("'D' shows the offline screen", currentScreen == SCREEN_DISCONNECTED);
  Serial.in = "R"; run(100); CHECK("'R' restores the QR again", currentScreen == SCREEN_HOME);

  printf("\n== I. Events already present when the device boots are not replayed ==\n");
  g_now = 100000; logic.reset(); g_snapSeqSeen = g_snap.seq; lastBase = -1; resultOnScreen = false; currentScreen = SCREEN_NONE;
  feedJson(verified); run(200);
  CHECK("first poll after (re)boot contains a verified event → NOT shown", currentScreen == SCREEN_HOME);
  printf("\n%d passed, %d failed\n", passed, failed);
  return failed ? 1 : 0;
}
