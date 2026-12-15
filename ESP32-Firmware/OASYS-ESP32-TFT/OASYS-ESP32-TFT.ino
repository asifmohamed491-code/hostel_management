// Smart Hostel Attendance Terminal - ESP32 DevKit V1 + ILI9488 320x480
// Display: DIYables TFT SPI 1.0.3 (unchanged)
// UI: Pixel-Perfect Professional Glassmorphism Layout with Wrapped Status Text
//
// OASYS live-QR integration: the terminal polls the OASYS backend (device-key authenticated),
// shows the Warden's active attendance QR, and shows the QR scan result reported by the backend.
// All networking runs in its own FreeRTOS task (core 0); this loop only draws (core 1).
// Settings live in oasys_config.h; the pure logic lives in oasys_protocol.h.
#include <SPI.h>
#include <DIYables_TFT_SPI.h>
#include <string.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <time.h>
#include "oasys_config.h"
#include "oasys_protocol.h"
#include "oasys_root_ca.h"

// Defaults so an OLDER oasys_config.h (without the HTTPS / NTP settings) still builds and still verifies
// certificates. Anything defined in oasys_config.h wins.
#ifndef OASYS_USE_BUILTIN_ROOTS
  #define OASYS_USE_BUILTIN_ROOTS        1      // trust the Let's Encrypt roots in oasys_root_ca.h
#endif
#ifndef OASYS_ALLOW_INSECURE_TLS
  #define OASYS_ALLOW_INSECURE_TLS       0
#endif
#ifndef OASYS_HTTPS_CONNECT_TIMEOUT_MS
  #define OASYS_HTTPS_CONNECT_TIMEOUT_MS 10000  // TLS needs far longer than plain HTTP on a LAN
#endif
#ifndef OASYS_HTTPS_TIMEOUT_MS
  #define OASYS_HTTPS_TIMEOUT_MS         10000  // hosted backends cold-start (serverless + database)
#endif
#ifndef OASYS_TLS_HANDSHAKE_TIMEOUT_S
  #define OASYS_TLS_HANDSHAKE_TIMEOUT_S  20     // SECONDS (WiFiClientSecure::setHandshakeTimeout)
#endif
#ifndef OASYS_NTP_SERVER_1
  #define OASYS_NTP_SERVER_1             "pool.ntp.org"
#endif
#ifndef OASYS_NTP_SERVER_2
  #define OASYS_NTP_SERVER_2             "time.google.com"
#endif
#ifndef OASYS_NTP_SERVER_3
  #define OASYS_NTP_SERVER_3             "time.cloudflare.com"
#endif
#ifndef OASYS_NTP_TIMEOUT_MS
  #define OASYS_NTP_TIMEOUT_MS           15000  // how long one poll waits for the first NTP sync
#endif
#ifndef OASYS_NET_TASK_STACK
  #define OASYS_NET_TASK_STACK           16384  // bytes; mbedTLS needs more stack than plain HTTP (was 12288)
#endif

// Poppins fonts: use the original PoppinsFonts.h when it sits next to this sketch, otherwise
// fall back to the built-in font (the UI still works, but looks different).
#if __has_include("PoppinsFonts.h")
  #include "PoppinsFonts.h"
#else
  #warning "PoppinsFonts.h not found next to the sketch - using the built-in fallback font. Copy your PoppinsFonts.h here to get the original look."
  #define HAS_POPPINS_SEMIBOLD 0
  #define HAS_POPPINS_MEDIUM   0
  #define HAS_POPPINS_REGULAR  0
#endif

// Screen enum states
enum Screen { 
  SCREEN_NONE, 
  SCREEN_STARTUP, 
  SCREEN_CONNECTING, 
  SCREEN_HOME, 
  SCREEN_PRESENT, 
  SCREEN_FAILED,
  SCREEN_EXPIRED,
  SCREEN_DISCONNECTED,
  SCREEN_INVALID_QR,
  SCREEN_NO_SESSION
};
static Screen currentScreen = SCREEN_NONE;

// ----- QR backend selection (compile-time) -----
#define QR_BACKEND_NONE   0
#define QR_BACKEND_RICMOO 1
#define QR_BACKEND_IDF    2

#if __has_include("qrcode.h")
  #include "qrcode.h"
  #if defined(ECC_MEDIUM)
    #define QR_BACKEND QR_BACKEND_RICMOO
  #elif defined(ESP_QRCODE_CONFIG_DEFAULT)
    #define QR_BACKEND QR_BACKEND_IDF
  #else
    #define QR_BACKEND QR_BACKEND_NONE
  #endif
#else
  #define QR_BACKEND QR_BACKEND_NONE
#endif

// ===== PINS (unchanged) =====
#define TFT_CS_PIN    5
#define TFT_DC_PIN    2
#define TFT_RST_PIN   4
#define SPI_SCK_PIN   18
#define SPI_MISO_PIN  19
#define SPI_MOSI_PIN  23
#define BLUE_LED      25
#define GREEN_LED     27
#define RED_LED       26
#define BUZZER        22

// ===== BUZZER POLARITY =====
#define BUZZER_ACTIVE_HIGH true

#if BUZZER_ACTIVE_HIGH
  #define BUZZER_ON_LEVEL    HIGH
  #define BUZZER_OFF_LEVEL   LOW
#else
  #define BUZZER_ON_LEVEL    LOW
  #define BUZZER_OFF_LEVEL   HIGH
#endif

// ===== SCREEN DIMENSIONS =====
const int SCREEN_W = 320;
const int SCREEN_H = 480;

// ===== DISPLAY DRIVER =====
DIYables_ILI9488_SPI tft(320, 480, TFT_CS_PIN, TFT_DC_PIN, TFT_RST_PIN);

// ===== HIGH-END GLASS PALETTE =====
using Color = decltype(DIYables_TFT_SPI::colorRGB(0, 0, 0));

const Color C_BG_DARK       = DIYables_TFT_SPI::colorRGB(18, 14, 28);    // Rich Deep Violet-Black
const Color C_BG_OVERLAY    = DIYables_TFT_SPI::colorRGB(28, 22, 44);    // Soft Elevation Tint
const Color C_CARD_GLASS    = DIYables_TFT_SPI::colorRGB(32, 26, 52);    // Glass Card Fill
const Color C_BORDER_GLASS  = DIYables_TFT_SPI::colorRGB(139, 92, 246);  // Accent Violet Boundary
const Color C_BORDER_SOFT   = DIYables_TFT_SPI::colorRGB(68, 54, 98);    // Soft Glass Sub-border
const Color C_SHINE_LINE    = DIYables_TFT_SPI::colorRGB(216, 180, 254); // Top Specular Glass Reflection

const Color C_WHITE         = DIYables_TFT_SPI::colorRGB(255, 255, 255);
const Color C_BLACK         = DIYables_TFT_SPI::colorRGB(0, 0, 0);
const Color C_TEXT_WHITE    = DIYables_TFT_SPI::colorRGB(248, 250, 252);
const Color C_TEXT_MUTED    = DIYables_TFT_SPI::colorRGB(196, 181, 253); // Soft Lavender Grey
const Color C_SUCCESS       = DIYables_TFT_SPI::colorRGB(34, 197, 94);   // #22C55E
const Color C_DANGER        = DIYables_TFT_SPI::colorRGB(239, 68, 68);   // #EF4444
const Color C_SKY_BLUE      = DIYables_TFT_SPI::colorRGB(56, 189, 248);  // #38BDF8

// ===== FONT ASSIGNMENT SELECTORS =====
const GFXfont* getSemiBoldFont() {
#if HAS_POPPINS_SEMIBOLD
  return (const GFXfont*)&Poppins_SemiBold14pt7b;
#else
  return nullptr;
#endif
}

const GFXfont* getMediumFont() {
#if HAS_POPPINS_MEDIUM
  return (const GFXfont*)&Poppins_Medium12pt7b;
#else
  return nullptr;
#endif
}

const GFXfont* getRegularFont() {
#if HAS_POPPINS_REGULAR
  return (const GFXfont*)&Poppins_Regular9pt7b;
#else
  return nullptr;
#endif
}

// ===== CUSTOM FONT RENDERING ENGINE =====
int getTextWidthCustom(const char* text, const GFXfont* font) {
  if (!font || !text) return 0;
  int w = 0;
  while (*text) {
    uint8_t c = (uint8_t)*text++;
    if (c >= font->first && c <= font->last) {
      GFXglyph *glyph = &(font->glyph[c - font->first]);
      w += glyph->xAdvance;
    }
  }
  return w;
}

void drawCharCustom(int x, int y, unsigned char c, Color color, const GFXfont* font) {
  if (c < font->first || c > font->last) return;
  GFXglyph *glyph = &(font->glyph[c - font->first]);
  uint8_t  *bitmap = font->bitmap;
  uint16_t bo = glyph->bitmapOffset;
  uint8_t  w  = glyph->width;
  uint8_t  h  = glyph->height;
  int8_t   xo = glyph->xOffset;
  int8_t   yo = glyph->yOffset;
  uint8_t  bits = 0, bit = 0;

  for (int yy = 0; yy < h; yy++) {
    for (int xx = 0; xx < w; xx++) {
      if (!(bit++ & 7)) {
        bits = pgm_read_byte(&bitmap[bo++]);
      }
      if (bits & 0x80) {
        int px = x + xo + xx;
        int py = y + yo + yy;
        if (px >= 0 && px < SCREEN_W && py >= 0 && py < SCREEN_H) {
          tft.drawPixel(px, py, color);
        }
      }
      bits <<= 1;
    }
  }
}

void drawStringCustom(const char* text, int x, int y, Color color, const GFXfont* font) {
  while (*text) {
    uint8_t c = (uint8_t)*text++;
    if (c >= font->first && c <= font->last) {
      GFXglyph *glyph = &(font->glyph[c - font->first]);
      drawCharCustom(x, y, c, color, font);
      x += glyph->xAdvance;
    }
  }
}

void drawCentered(const char* text, int y, uint8_t fallbackSize, Color color, const GFXfont* customFont = nullptr) {
  if (customFont != nullptr) {
    int w = getTextWidthCustom(text, customFont);
    int x = (SCREEN_W - w) / 2;
    if (x < 6) x = 6;
    drawStringCustom(text, x, y, color, customFont);
  } else {
    int w = strlen(text) * 6 * fallbackSize;
    tft.setTextSize(fallbackSize);
    tft.setTextColor(color);
    tft.setCursor((SCREEN_W - w) / 2, y);
    tft.print(text);
  }
}

// ===== UI RENDER HELPERS =====

void renderGlassCard(int x, int y, int w, int h, Color accent = C_BORDER_GLASS) {
  tft.fillRect(x, y, w, h, C_CARD_GLASS);
  tft.drawRect(x, y, w, h, C_BORDER_SOFT);
  tft.drawRect(x - 1, y - 1, w + 2, h + 2, C_BG_DARK);
  tft.drawFastHLine(x + 2, y + 1, w - 4, C_SHINE_LINE);
  tft.fillRect(x + 1, y + 1, w - 2, 3, accent);
}

// ===== QR STORAGE =====
#define QR_MAX_MODULES 57
static uint8_t qrMod[QR_MAX_MODULES][QR_MAX_MODULES];
static int     qrN     = 0;
static bool    qrReady = false;
static bool    qrError = false;   // payload could not be encoded (too long / generator failure)

#if QR_BACKEND == QR_BACKEND_IDF
static void qrCaptureCb(esp_qrcode_handle_t q) {
  int n = esp_qrcode_get_size(q);
  if (n <= 0 || n > QR_MAX_MODULES) { qrN = 0; return; }
  for (int y = 0; y < n; y++)
    for (int x = 0; x < n; x++)
      qrMod[y][x] = esp_qrcode_get_module(q, x, y) ? 1 : 0;
  qrN = n;
}
#endif

#if QR_BACKEND == QR_BACKEND_RICMOO
// Buffer for the largest supported version (OASYS_QR_MAX_VERSION = 10 -> 57x57 modules = 407 bytes).
static uint8_t qrBuffer[407];
#endif

// Encodes `payload` completely or not at all. The QR version is chosen from the payload length
// (see oasysQrVersionForLength); a payload that does not fit is REFUSED, never truncated.
bool buildQr(const char* payload) {
  qrN = 0;
  qrError = false;
  const int version = oasysQrVersionForLength(strlen(payload));
  if (version == 0) {
    Serial.printf("QR payload too long (%u bytes, max supported 213)\n", (unsigned)strlen(payload));
    qrError = true;
    qrReady = false;
    return false;
  }
#if QR_BACKEND == QR_BACKEND_RICMOO
  if (qrcode_getBufferSize(version) <= sizeof(qrBuffer)) {
    QRCode q;
    if (qrcode_initText(&q, qrBuffer, version, ECC_MEDIUM, payload) == 0) {
      int n = q.size;
      if (n > 0 && n <= QR_MAX_MODULES) {
        for (int y = 0; y < n; y++)
          for (int x = 0; x < n; x++)
            qrMod[y][x] = qrcode_getModule(&q, x, y) ? 1 : 0;
        qrN = n;
      }
    }
  }
#elif QR_BACKEND == QR_BACKEND_IDF
  esp_qrcode_config_t cfg;
  memset(&cfg, 0, sizeof(cfg));
  cfg.display_func       = qrCaptureCb;
  cfg.max_qrcode_version = OASYS_QR_MAX_VERSION;
  cfg.qrcode_ecc_level   = ESP_QRCODE_ECC_MED;
  esp_qrcode_generate(&cfg, payload);
#else
  (void)payload;
#endif
  qrReady = (qrN > 0);
  qrError = !qrReady;
  return qrReady;
}

// ===== BUZZER SEQUENCER =====
static const uint16_t SUCCESS_PATTERN[] = { 120, 120, 120 };
static const uint16_t FAILURE_PATTERN[] = { 300, 250, 300, 250, 300 };

static const uint16_t* buzzPattern   = nullptr;
static uint8_t         buzzSteps     = 0;
static uint8_t         buzzIndex     = 0;
static unsigned long   buzzStepStart = 0;
static bool            buzzerOn      = false;

void stopBuzzer() {
  digitalWrite(BUZZER, BUZZER_OFF_LEVEL);
  buzzerOn    = false;
  buzzPattern = nullptr;
  buzzSteps   = 0;
  buzzIndex   = 0;
}

void startBuzzerPattern(const uint16_t* pattern, uint8_t steps) {
  buzzPattern   = pattern;
  buzzSteps     = steps;
  buzzIndex     = 0;
  buzzStepStart = millis();
  buzzerOn      = true;
  digitalWrite(BUZZER, BUZZER_ON_LEVEL);
}

void updateBuzzer() {
  if (buzzPattern == nullptr) return;

  if ((unsigned long)(millis() - buzzStepStart) >= buzzPattern[buzzIndex]) {
    buzzStepStart += buzzPattern[buzzIndex];
    buzzIndex++;

    if (buzzIndex >= buzzSteps) {
      stopBuzzer();
      return;
    }

    buzzerOn = ((buzzIndex & 1) == 0);
    digitalWrite(BUZZER, buzzerOn ? BUZZER_ON_LEVEL : BUZZER_OFF_LEVEL);
  }
}

void playSuccessBeep() {
  startBuzzerPattern(SUCCESS_PATTERN, sizeof(SUCCESS_PATTERN) / sizeof(SUCCESS_PATTERN[0]));
}

void playFailureBeep() {
  startBuzzerPattern(FAILURE_PATTERN, sizeof(FAILURE_PATTERN) / sizeof(FAILURE_PATTERN[0]));
}

// ===== UI COMPONENTS =====

void drawHeader() {
  tft.fillRect(0, 0, SCREEN_W, 68, C_BG_OVERLAY);
  tft.drawFastHLine(0, 68, SCREEN_W, C_BORDER_SOFT);
  tft.fillRect(0, 69, SCREEN_W, 3, C_BORDER_GLASS);

  if (getSemiBoldFont()) {
    drawCentered("SMART HOSTEL", 28, 2, C_TEXT_WHITE, getSemiBoldFont());
    drawCentered("ATTENDANCE", 57, 2, C_SKY_BLUE, getSemiBoldFont());
  } else {
    drawCentered("SMART HOSTEL", 12, 2, C_TEXT_WHITE);
    drawCentered("ATTENDANCE", 38, 2, C_SKY_BLUE);
  }
}

void drawFooter(const char* label = "DEVICE READY", Color dotColor = C_SKY_BLUE) {
  tft.fillRect(0, 428, SCREEN_W, 52, C_BG_OVERLAY);
  tft.drawFastHLine(0, 427, SCREEN_W, C_BORDER_SOFT);
  tft.fillRect(0, 428, SCREEN_W, 1, C_SHINE_LINE);

  const GFXfont* reg = getRegularFont();
  int textW = reg ? getTextWidthCustom(label, reg) : (strlen(label) * 12);
  int dotR = 5;
  int gap  = 12;
  int startX = (SCREEN_W - (dotR * 2 + gap + textW)) / 2;
  int cy = 428 + (52 / 2);

  tft.fillCircle(startX + dotR, cy, dotR + 2, C_BG_DARK);
  tft.fillCircle(startX + dotR, cy, dotR, dotColor);

  if (reg) {
    drawStringCustom(label, startX + (dotR * 2) + gap, cy + 4, C_TEXT_WHITE, reg);
  } else {
    tft.setTextSize(2);
    tft.setTextColor(C_TEXT_WHITE);
    tft.setCursor(startX + (dotR * 2) + gap, cy - 8);
    tft.print(label);
  }
}

void drawQrPanel() {
  const int BOX_SIZE = 250;
  const int BOX_X = (SCREEN_W - BOX_SIZE) / 2;
  const int BOX_Y = 126;

  renderGlassCard(BOX_X - 6, BOX_Y - 6, BOX_SIZE + 12, BOX_SIZE + 12, C_BORDER_GLASS);

  tft.fillRect(BOX_X, BOX_Y, BOX_SIZE, BOX_SIZE, C_WHITE);
  tft.drawRect(BOX_X - 1, BOX_Y - 1, BOX_SIZE + 2, BOX_SIZE + 2, C_SHINE_LINE);

  if (!qrReady) {
    drawCentered(qrError ? "QR ERROR" : "GENERATING QR...", BOX_Y + 115, 2, C_DANGER, getMediumFont());
    drawCentered(qrError ? "SEE SERIAL LOG" : "PLEASE WAIT", BOX_Y + 145, 1, C_BG_DARK, getRegularFont());
    return;
  }

  int n = qrN; 
  int ms = (BOX_SIZE - 20) / n;
  if (ms < 1) ms = 1;

  int qrRenderW = n * ms;
  int ox = BOX_X + (BOX_SIZE - qrRenderW) / 2;
  int oy = BOX_Y + (BOX_SIZE - qrRenderW) / 2;

  for (int y = 0; y < n; y++) {
    int x = 0;
    while (x < n) {
      if (qrMod[y][x]) {
        int start = x;
        while (x < n && qrMod[y][x]) x++;
        tft.fillRect(ox + start * ms, oy + y * ms, (x - start) * ms, ms, C_BLACK);
      } else {
        x++;
      }
    }
  }
}

bool setQrPayload(const char* payload) {
  bool ok = buildQr(payload);
  if (currentScreen == SCREEN_HOME) drawQrPanel();
  return ok;
}

// ===== BODY SCREENS =====

void drawHomeBody() {
  tft.fillRect(0, 72, SCREEN_W, 356, C_BG_DARK);

  renderGlassCard(35, 84, 250, 32, C_BORDER_GLASS);
  drawCentered("SCAN QR TO MARK", 106, 2, C_TEXT_WHITE, getMediumFont());

  drawQrPanel();

  drawCentered("Hold your camera steady", 402, 1, C_TEXT_MUTED, getRegularFont());
  drawFooter("DEVICE ONLINE", C_SKY_BLUE);
}

void drawStatusBody(bool ok, const char* title, const char* line1, const char* line2, const char* hint, Color accentColor) {
  tft.fillRect(0, 72, SCREEN_W, 356, C_BG_DARK);

  const int CARD_X = 22;
  const int CARD_Y = 88;
  const int CARD_W = SCREEN_W - (CARD_X * 2); // 276px
  const int CARD_H = 324;

  renderGlassCard(CARD_X, CARD_Y, CARD_W, CARD_H, accentColor);

  int iconCX = SCREEN_W / 2;
  int iconCY = CARD_Y + 56;
  int iconR  = 34;

  tft.fillCircle(iconCX, iconCY, iconR + 5, C_BG_DARK);
  tft.fillCircle(iconCX, iconCY, iconR + 2, C_BORDER_SOFT);
  tft.fillCircle(iconCX, iconCY, iconR, accentColor);

  if (ok) {
    for (int d = -2; d <= 2; d++) {
      tft.drawLine(iconCX - 15, iconCY + d,      iconCX - 4,  iconCY + 11 + d, C_WHITE);
      tft.drawLine(iconCX - 4,  iconCY + 11 + d, iconCX + 16, iconCY - 11 + d, C_WHITE);
    }
  } else {
    for (int d = -2; d <= 2; d++) {
      tft.drawLine(iconCX - 12 + d, iconCY - 12, iconCX + 12 + d, iconCY + 12, C_WHITE);
      tft.drawLine(iconCX + 12 + d, iconCY - 12, iconCX - 12 + d, iconCY + 12, C_WHITE);
    }
  }

  // 1. Primary Title (PRESENT / FAILED)
  drawCentered(title, CARD_Y + 134, 3, C_TEXT_WHITE, getSemiBoldFont());

  // 2. Subtitle: Auto Two-Line Wrap (card bounds-kulla overflow aagadha maari)
  if (line2 != nullptr && strlen(line2) > 0) {
    drawCentered(line1, CARD_Y + 172, 2, accentColor, getMediumFont());
    drawCentered(line2, CARD_Y + 200, 2, accentColor, getMediumFont());
  } else {
    drawCentered(line1, CARD_Y + 186, 2, accentColor, getMediumFont());
  }

  // 3. Subtle Glass Separator
  tft.drawFastHLine(CARD_X + 24, CARD_Y + 232, CARD_W - 48, C_BORDER_SOFT);
  tft.drawFastHLine(CARD_X + 24, CARD_Y + 233, CARD_W - 48, C_SHINE_LINE);

  // 4. Hint Message (Inside comfortable bottom padding)
  drawCentered(hint, CARD_Y + 274, 1, C_TEXT_MUTED, getRegularFont());
}

void showScreen(Screen s) {
  if (s == currentScreen) return;
  currentScreen = s;
  switch (s) {
    case SCREEN_STARTUP:
      tft.fillRect(0, 72, SCREEN_W, 356, C_BG_DARK);
      renderGlassCard(28, 140, 264, 150, C_BORDER_GLASS);
      drawCentered("WELCOME", 195, 3, C_TEXT_WHITE, getSemiBoldFont());
      drawCentered("INITIALIZING SYSTEM", 240, 2, C_SKY_BLUE, getRegularFont());
      drawFooter("STARTING UP...", C_SKY_BLUE);
      break;
    case SCREEN_CONNECTING:
      tft.fillRect(0, 72, SCREEN_W, 356, C_BG_DARK);
      renderGlassCard(28, 140, 264, 150, C_BORDER_GLASS);
      drawCentered("CONNECTING WI-FI", 195, 2, C_TEXT_WHITE, getSemiBoldFont());
      drawCentered("PLEASE WAIT...", 240, 2, C_SKY_BLUE, getRegularFont());
      drawFooter("CONNECTING...", C_SKY_BLUE);
      break;
    case SCREEN_HOME:
      drawHomeBody();
      break;
    case SCREEN_PRESENT:
      // Shown only when the backend reports a genuine, complete verification success.
      // "ATTENDANCE" matrum "MARKED" endru rendu lines-a split seyyappattulladhu
      drawStatusBody(true, "QR VERIFIED", "ATTENDANCE", "MARKED", "Have a wonderful day!", C_SUCCESS);
      drawFooter("VERIFIED SUCCESS", C_SUCCESS);
      break;
    case SCREEN_FAILED:
      drawStatusBody(false, "FAILED", "ATTENDANCE", "NOT MARKED", "Please try scanning again", C_DANGER);
      drawFooter("SCAN FAILED", C_DANGER);
      break;
    case SCREEN_EXPIRED:
      drawStatusBody(false, "EXPIRED", "SESSION", "TIMEOUT", "Waiting for code refresh", C_DANGER);
      drawFooter("SESSION EXPIRED", C_DANGER);
      break;
    case SCREEN_DISCONNECTED:
      drawStatusBody(false, "OFFLINE", "NETWORK", "ERROR", "Check WiFi or Server API", C_DANGER);
      drawFooter("OFFLINE MODE", C_DANGER);
      break;
    case SCREEN_INVALID_QR:
      drawStatusBody(false, "INVALID QR", "QR CODE", "NOT RECOGNIZED", "Scan the QR shown here", C_DANGER);
      drawFooter("INVALID QR", C_DANGER);
      break;
    case SCREEN_NO_SESSION:
      drawStatusBody(false, "NO SESSION", "ATTENDANCE", "NOT STARTED", "Waiting for warden to start", C_SKY_BLUE);
      drawFooter("WAITING FOR SESSION", C_SKY_BLUE);
      break;
    default: break;
  }
}

// Redraw a screen even if it is already the current one (a second INVALID QR must flash again).
void forceScreen(Screen s) {
  currentScreen = SCREEN_NONE;
  showScreen(s);
}

// ===== LED helpers (same behaviour as the original sketch) =====
static void ledsSuccess() { digitalWrite(GREEN_LED, HIGH); digitalWrite(RED_LED, LOW); }
static void ledsFailure() { digitalWrite(RED_LED, HIGH);   digitalWrite(GREEN_LED, LOW); }
static void ledsIdle()    { digitalWrite(GREEN_LED, LOW);  digitalWrite(RED_LED, LOW); }

// ============================================================================
// NETWORK TASK (core 0): Wi-Fi supervision + HTTP polling. Never touches the display.
// ============================================================================
#define OASYS_STATE_PATH "/api/device/attendance/state"

struct NetSnapshot {
  uint32_t   seq;
  bool       ok;
  OasysState state;
};
static NetSnapshot       g_snap;
static SemaphoreHandle_t g_snapMutex = nullptr;
static uint32_t          g_snapSeqSeen = 0;

static bool configIsPlaceholder() {
  return strcmp(OASYS_WIFI_SSID, "YOUR_WIFI_SSID") == 0 ||
         strcmp(OASYS_DEVICE_KEY, "PASTE_THE_ESP32_DEVICE_KEY_HERE") == 0;
}

static void postSnapshot(bool ok, const OasysState* st) {
  if (xSemaphoreTake(g_snapMutex, pdMS_TO_TICKS(200)) != pdTRUE) return;
  g_snap.seq++;
  g_snap.ok = ok;
  if (ok && st) g_snap.state = *st;
  xSemaphoreGive(g_snapMutex);
}

// ---------------------------------------------------------------------------
// Diagnostics. NEVER prints the device key or the Wi-Fi password.
// ---------------------------------------------------------------------------
static const char* sessionKindName(OasysSessionKind k) {
  return k == OASYS_SESSION_ACTIVE ? "active" : (k == OASYS_SESSION_EXPIRED ? "expired" : "none");
}

static void logHeap() {
  Serial.printf("API: free heap %u bytes, largest free block %u bytes\n", (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMaxAllocHeap());
}

// ---------------------------------------------------------------------------
// Time. TLS certificates have validity dates, so HTTPS needs a correct clock. An ESP32 starts at
// 1970 and only learns the time over NTP; without it every verification fails with the same
// generic mbedTLS error. Plain http:// (LAN) does not need the clock.
// ---------------------------------------------------------------------------
static bool g_ntpStarted = false;

static bool clockIsValid() { return oasysTimeIsValid((long long)time(nullptr)); }

static void logUtcNow() {
  time_t t = time(nullptr);
  struct tm tmv;
  gmtime_r(&t, &tmv);
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%d %H:%M:%S", &tmv);
  Serial.printf("NTP: time synchronised, UTC now %s\n", buf);
}

// Blocks only the network task (never the display) for up to OASYS_NTP_TIMEOUT_MS.
static bool ensureTimeSynced() {
  static bool announced = false;
  if (clockIsValid()) {
    if (!announced) { logUtcNow(); announced = true; }
    return true;
  }
  announced = false;                                   // lost/never had time: announce again when it arrives
  Serial.printf("NTP: clock not set yet, syncing with %s, %s, %s ...\n", OASYS_NTP_SERVER_1, OASYS_NTP_SERVER_2, OASYS_NTP_SERVER_3);
  configTime(0, 0, OASYS_NTP_SERVER_1, OASYS_NTP_SERVER_2, OASYS_NTP_SERVER_3);   // (re)starts SNTP; safe to repeat
  g_ntpStarted = true;
  const uint32_t t0 = millis();
  while ((uint32_t)(millis() - t0) < OASYS_NTP_TIMEOUT_MS) {
    if (clockIsValid()) { logUtcNow(); announced = true; return true; }
    if (WiFi.status() != WL_CONNECTED) return false;
    vTaskDelay(pdMS_TO_TICKS(250));
  }
  Serial.printf("NTP: time NOT synchronised after %u ms - HTTPS certificates cannot be checked. Is UDP port 123 blocked on this network?\n", (unsigned)OASYS_NTP_TIMEOUT_MS);
  return false;
}

// ---------------------------------------------------------------------------
// TLS trust. For https:// the server certificate is ALWAYS verified, in this order of preference:
//   1. OASYS_ROOT_CA from oasys_config.h (your own PEM)     2. the built-in Let's Encrypt + Google Trust Services roots
//   3. nothing verifies ONLY if you explicitly set OASYS_ALLOW_INSECURE_TLS 1 and disabled (1)+(2)
//   4. otherwise the request is REFUSED (a WiFiClientSecure with no trust anchor cannot connect at
//      all - the core returns -1 before opening a socket, which HTTPClient reports as "connection refused").
// ---------------------------------------------------------------------------
static bool configureTls(WiFiClientSecure& c) {
  static bool     everNoted = false;
  static uint32_t lastNote = 0;
  const bool note = !everNoted || (uint32_t)(millis() - lastNote) > 60000;   // announce the trust mode once a minute, not every poll
  if (note) { everNoted = true; lastNote = millis(); }
#if defined(OASYS_ROOT_CA)
  c.setCACert(OASYS_ROOT_CA);
  if (note) Serial.println(F("TLS: certificate verification ON (CA from oasys_config.h)"));
  return true;
#elif OASYS_USE_BUILTIN_ROOTS
  c.setCACert(OASYS_BUILTIN_ROOT_CA);
  if (note) Serial.println(F("TLS: certificate verification ON (built-in roots: ISRG Root X1 + X2, GTS Root R1)"));
  return true;
#elif OASYS_ALLOW_INSECURE_TLS
  c.setInsecure();
  if (note) Serial.println(F("TLS: WARNING - certificate verification is DISABLED (OASYS_ALLOW_INSECURE_TLS 1). Testing only!"));
  return true;
#else
  (void)c;
  if (note) Serial.println(F("TLS: ERROR - https:// URL but no trust anchor configured; refusing to connect without certificate verification"));
  return false;
#endif
}

// The mbedTLS reason of the last failed HTTPS attempt. Captured here (while the client object still
// exists) and PRINTED by netPollOnce() inside the same rate limit as the rest of the failure report.
static int  g_tlsErr = 0;
static char g_tlsErrText[96] = {0};

static void captureTlsError(WiFiClientSecure& c) {
  g_tlsErrText[0] = 0;
  g_tlsErr = c.lastError(g_tlsErrText, sizeof(g_tlsErrText));
}

// One authenticated GET. Returns true only for HTTP 200 + a fully valid body.
// `httpCode` receives the HTTP status (>0), an HTTPClient error (-1..-11) or an OASYS_ERR_* code.
static bool fetchState(OasysState& out, int& httpCode) {
  String url = String(OASYS_BASE_URL) + OASYS_STATE_PATH;
  const bool https = oasysUrlIsHttps(url.c_str());

  // Certificate validity dates can only be checked with a correct clock.
  if (https && !ensureTimeSynced()) { httpCode = OASYS_ERR_NO_TIME; return false; }

  WiFiClient       plain;
  WiFiClientSecure secure;
  HTTPClient       http;

  bool began;
  if (https) {
    if (!configureTls(secure)) { httpCode = OASYS_ERR_NO_TRUST; return false; }
    secure.setHandshakeTimeout(OASYS_TLS_HANDSHAKE_TIMEOUT_S);
    began = http.begin(secure, url);
  } else {
    began = http.begin(plain, url);
  }
  if (!began) { httpCode = OASYS_ERR_BEGIN; return false; }

  http.setConnectTimeout(https ? OASYS_HTTPS_CONNECT_TIMEOUT_MS : OASYS_HTTP_CONNECT_TIMEOUT_MS);
  http.setTimeout(https ? OASYS_HTTPS_TIMEOUT_MS : OASYS_HTTP_TIMEOUT_MS);
  http.addHeader("Authorization", String("Bearer ") + OASYS_DEVICE_KEY);
  http.addHeader("Accept", "application/json");
  // Redirects are deliberately NOT followed (the default): the key must never be re-sent elsewhere.

  g_tlsErr = 0;
  httpCode = http.GET();
  if (httpCode < 0 && https) captureTlsError(secure);   // exact mbedTLS reason while the client object still exists

  bool ok = false;
  if (httpCode == 200) {
    int len = http.getSize();   // -1 when chunked/unknown
    if (len < 0 || len <= OASYS_MAX_BODY_BYTES) {
      String body = http.getString();
      if (body.length() > 0 && body.length() <= OASYS_MAX_BODY_BYTES) {
        ok = oasysParseState(body.c_str(), body.length(), out);
        if (!ok) httpCode = OASYS_ERR_MALFORMED;
      } else {
        httpCode = OASYS_ERR_BODY;
      }
    } else {
      httpCode = OASYS_ERR_BODY;
    }
  }
  http.end();
  return ok;
}

// One iteration of the network task: supervise Wi-Fi, poll once, publish the result, log what happened.
static void netPollOnce() {
  static OasysState parsed;                 // kept off the task stack
  static bool     wasConnected = false;
  static uint32_t lastWifiAttempt = millis();
  static uint32_t lastFailLog = 0;
  static int      lastFailCode = 0;
  static int      lastFailTlsErr = 0;
  static bool     lastWasOk = false;

  if (configIsPlaceholder()) {              // nothing sensible to connect to: report "offline"
    postSnapshot(false, nullptr);
    return;
  }

  const bool connected = (WiFi.status() == WL_CONNECTED);
  if (connected && !wasConnected) {
    Serial.printf("Wi-Fi: connected, IP %s, signal %d dBm\n", WiFi.localIP().toString().c_str(), (int)WiFi.RSSI());
  } else if (!connected && wasConnected) {
    Serial.println(F("Wi-Fi: connection lost"));
  }
  wasConnected = connected;

  if (!connected) {
    uint32_t now = millis();
    if ((uint32_t)(now - lastWifiAttempt) >= OASYS_WIFI_RETRY_MS) {
      Serial.println(F("Wi-Fi down - reconnecting"));
      WiFi.disconnect();
      WiFi.begin(OASYS_WIFI_SSID, OASYS_WIFI_PASSWORD);
      lastWifiAttempt = now;
    }
    lastWasOk = false;
    postSnapshot(false, nullptr);
    return;
  }

  int code = 0;
  const bool ok = fetchState(parsed, code);
  postSnapshot(ok, ok ? &parsed : nullptr);

  if (ok) {
    if (!lastWasOk) {                       // first success after boot / after a failure
      Serial.printf("API: OK (HTTP 200), session %s%s\n", sessionKindName(parsed.kind),
                    oasysUrlIsHttps(OASYS_BASE_URL) ? ", TLS certificate verified" : "");
      Serial.printf("API: network task stack headroom %u bytes\n", (unsigned)uxTaskGetStackHighWaterMark(NULL));
    }
    lastWasOk = true;
    lastFailCode = 0;
    return;
  }

  lastWasOk = false;
  const bool changed = (code != lastFailCode) || (g_tlsErr != lastFailTlsErr);
  if (changed || (uint32_t)(millis() - lastFailLog) > 10000) {    // rate-limited, but a NEW problem is shown at once
    lastFailLog = millis();
    lastFailCode = code;
    lastFailTlsErr = g_tlsErr;
    if (code < 0 && code >= -11) Serial.printf("API: request failed, code %d (%s)\n", code, HTTPClient::errorToString(code).c_str());
    else                         Serial.printf("API: request failed, code %d\n", code);
    if (g_tlsErr != 0) {
      Serial.printf("TLS: mbedTLS error %d (-0x%04X): %s\n", g_tlsErr, (unsigned)(-g_tlsErr), g_tlsErrText);
      const char* why = oasysDescribeTlsError(g_tlsErr);
      if (why) Serial.printf("TLS: %s\n", why);
    }
    Serial.printf("API: %s\n", oasysDescribeFailure(code, oasysUrlIsHttps(OASYS_BASE_URL)));
    logHeap();
  }
}

static void netTask(void*) {
  for (;;) {
    netPollOnce();
    vTaskDelay(pdMS_TO_TICKS(OASYS_POLL_INTERVAL_MS));
  }
}

// ============================================================================
// MAIN LOOP STATE (core 1): drawing, LEDs, buzzer
// ============================================================================
static OasysLogic    logic;
static int           lastBase       = -1;     // last OasysBase applied to the screen (-1 = none)
static bool          resultOnScreen = false;  // a scan-result screen is currently shown
static bool          bootSplash     = true;
static unsigned long bootStartMs    = 0;

static void showScanResult(OasysEventType t) {
  switch (t) {
    case OASYS_EVT_VERIFIED:
      ledsSuccess();
      playSuccessBeep();
      forceScreen(SCREEN_PRESENT);          // title "QR VERIFIED"
      break;
    case OASYS_EVT_INVALID:
      ledsFailure();
      playFailureBeep();
      forceScreen(SCREEN_INVALID_QR);
      break;
    case OASYS_EVT_EXPIRED:
      ledsFailure();
      playFailureBeep();
      forceScreen(SCREEN_EXPIRED);
      break;
  }
  resultOnScreen = true;
}

// Applies the screen / LED / buzzer for the steady state; only acts when the state CHANGES.
static void applyBase(OasysBase b) {
  if ((int)b == lastBase) return;
  lastBase = (int)b;
  switch (b) {
    case OASYS_BASE_CONNECTING:
      ledsIdle();
      stopBuzzer();
      showScreen(SCREEN_CONNECTING);
      break;
    case OASYS_BASE_HOME:
      ledsIdle();
      stopBuzzer();
      showScreen(SCREEN_HOME);
      break;
    case OASYS_BASE_EXPIRED:
      ledsFailure();
      playFailureBeep();
      showScreen(SCREEN_EXPIRED);
      break;
    case OASYS_BASE_NO_SESSION:
      ledsIdle();
      stopBuzzer();
      showScreen(SCREEN_NO_SESSION);
      break;
    case OASYS_BASE_OFFLINE:
      ledsFailure();
      playFailureBeep();
      showScreen(SCREEN_DISCONNECTED);
      break;
  }
}

// Hand any new poll result from the network task to the logic (never blocks).
static void consumeSnapshot() {
  NetSnapshot local;
  bool have = false;
  if (xSemaphoreTake(g_snapMutex, 0) == pdTRUE) {
    if (g_snap.seq != g_snapSeqSeen) {
      g_snapSeqSeen = g_snap.seq;
      local = g_snap;
      have = true;
    }
    xSemaphoreGive(g_snapMutex);
  }
  if (!have) return;
  if (local.ok) logic.onPollOk(local.state, millis());
  else          logic.onPollFail();
}

// ===== SETUP =====
void setup() {
  Serial.begin(115200);

  digitalWrite(BUZZER, BUZZER_OFF_LEVEL);
  pinMode(BUZZER, OUTPUT);
  digitalWrite(BUZZER, BUZZER_OFF_LEVEL);

  pinMode(BLUE_LED, OUTPUT);
  pinMode(GREEN_LED, OUTPUT);
  pinMode(RED_LED, OUTPUT);
  digitalWrite(BLUE_LED, HIGH);
  digitalWrite(GREEN_LED, LOW);
  digitalWrite(RED_LED, LOW);

  SPI.begin(SPI_SCK_PIN, SPI_MISO_PIN, SPI_MOSI_PIN, -1);
  tft.begin();
  tft.setRotation(0);

  drawHeader();
  showScreen(SCREEN_STARTUP);
  bootStartMs = millis();

#if QR_BACKEND == QR_BACKEND_RICMOO
  Serial.println(F("QR backend: Ricmoo QRCode (qrcode_*)"));
#elif QR_BACKEND == QR_BACKEND_IDF
  Serial.println(F("QR backend: ESP-IDF qrcode.h (esp_qrcode_*)"));
#else
  Serial.println(F("QR backend: NONE - qrcode.h missing"));
#endif

#ifdef ESP_ARDUINO_VERSION_MAJOR
  Serial.printf("Arduino-ESP32 core %d.%d.%d\n", ESP_ARDUINO_VERSION_MAJOR, ESP_ARDUINO_VERSION_MINOR, ESP_ARDUINO_VERSION_PATCH);
#endif
  Serial.printf("Config: server %s (%s), device key %s\n", OASYS_BASE_URL,
                oasysUrlIsHttps(OASYS_BASE_URL) ? "HTTPS" : "plain HTTP - not encrypted",
                (strlen(OASYS_DEVICE_KEY) > 0 && strcmp(OASYS_DEVICE_KEY, "PASTE_THE_ESP32_DEVICE_KEY_HERE") != 0) ? "set" : "NOT SET");
  if (configIsPlaceholder()) {
    Serial.println(F("oasys_config.h still has placeholder Wi-Fi / device key values - edit it and re-upload."));
  } else {
    // Start Wi-Fi + the network task now; the startup splash is timed with millis() in loop().
    WiFi.persistent(false);
    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    WiFi.begin(OASYS_WIFI_SSID, OASYS_WIFI_PASSWORD);
  }

  g_snapMutex = xSemaphoreCreateMutex();
  memset(&g_snap, 0, sizeof(g_snap));
  xTaskCreatePinnedToCore(netTask, "oasysNet", OASYS_NET_TASK_STACK, nullptr, 1, nullptr, 0);
}

// ===== LOOP =====
void loop() {
  updateBuzzer();

#if OASYS_SERIAL_TEST_COMMANDS
  // Original serial test commands (UI preview). 'R' hands control back to the live state.
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == 'P' || c == 'p') {
      ledsSuccess();
      playSuccessBeep();
      showScreen(SCREEN_PRESENT);
    } else if (c == 'F' || c == 'f') {
      ledsFailure();
      playFailureBeep();
      showScreen(SCREEN_FAILED);
    } else if (c == 'E' || c == 'e') {
      ledsFailure();
      playFailureBeep();
      showScreen(SCREEN_EXPIRED);
    } else if (c == 'D' || c == 'd') {
      ledsFailure();
      playFailureBeep();
      showScreen(SCREEN_DISCONNECTED);
    } else if (c == 'I' || c == 'i') {
      ledsFailure();
      playFailureBeep();
      showScreen(SCREEN_INVALID_QR);
    } else if (c == 'N' || c == 'n') {
      ledsIdle();
      stopBuzzer();
      showScreen(SCREEN_NO_SESSION);
    } else if (c == 'R' || c == 'r') {
      ledsIdle();
      stopBuzzer();
      lastBase = -1;            // re-apply the real state on this pass
      resultOnScreen = false;
    }
    updateBuzzer();
  }
#endif

  // Startup splash (non-blocking replacement for the original delay(1200))
  if (bootSplash) {
    if ((unsigned long)(millis() - bootStartMs) < OASYS_BOOT_SPLASH_MS) return;
    bootSplash = false;
  }

  consumeSnapshot();
  const uint32_t now = millis();
  logic.tick(now);

  // New QR token → encode and (if the QR screen is up) redraw only the QR panel.
  char token[OASYS_TOKEN_MAX + 1];
  if (logic.takeQrChange(token, sizeof(token))) {
    bool ok = setQrPayload(token);
    Serial.printf("QR updated (%u chars): %s\n", (unsigned)strlen(token), ok ? "ok" : "FAILED");
  }

  // Scan results take priority for OASYS_RESULT_DISPLAY_MS, then the steady state returns.
  bool showing = logic.resultActive(now);
  if (!showing) {
    OasysEventType ev;
    if (logic.nextResult(now, OASYS_RESULT_DISPLAY_MS, ev)) {
      showScanResult(ev);
      showing = true;
    }
  }
  if (resultOnScreen && !showing) {
    resultOnScreen = false;
    lastBase = -1;              // force the steady-state screen (QR, expired, ...) to be restored
  }
  if (!showing) applyBase(logic.base());
}
