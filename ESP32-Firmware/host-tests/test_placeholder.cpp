#include <cstdio>
#include "OASYS-ESP32-TFT.ino"
uint32_t g_now = 0; int g_pin[64] = {0}; int g_pinWrites[64] = {0}; int g_buzzRising = 0; HardwareSerial Serial; SPIClass SPI; WiFiClass WiFi;
int main() { int bad = 0;
  setup(); for (int t = 0; t < 1400; t += 20) { g_now += 20; loop(); }
  bool msg = Serial.out.find("placeholder") != std::string::npos; printf("%s  placeholder config detected and reported on Serial\n", msg ? "PASS" : "FAIL"); bad += !msg;
  bool nowifi = configIsPlaceholder(); printf("%s  configIsPlaceholder() true for the shipped oasys_config.h\n", nowifi ? "PASS" : "FAIL"); bad += !nowifi;
  for (int i = 0; i < 3; i++) { postSnapshot(false, nullptr); for (int t = 0; t < 2000; t += 20) { g_now += 20; loop(); } }
  bool off = currentScreen == SCREEN_DISCONNECTED && g_pin[RED_LED] == 1; printf("%s  with placeholder config the terminal shows OFFLINE (red LED), never a fake QR\n", off ? "PASS" : "FAIL"); bad += !off;
  return bad; }
