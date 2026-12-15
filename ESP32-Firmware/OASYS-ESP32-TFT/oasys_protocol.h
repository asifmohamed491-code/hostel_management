// oasys_protocol.h
//
// Hardware-independent part of the OASYS ESP32 terminal firmware:
//   * parsing + validation of GET /api/device/attendance/state responses
//   * QR version / capacity checks (never silently truncates a token)
//   * de-duplication of scan events
//   * the display state machine (which screen / when) driven only by poll results + millis()
//
// It depends only on ArduinoJson 7.x, so it is unit-tested on a PC (see README → "Testing").
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <ArduinoJson.h>

// ───────────────────────── limits ─────────────────────────
#define OASYS_TOKEN_MAX        95   // longest QR token accepted from the server (buffer is +1)
#define OASYS_EVENT_ID_MAX     31
#define OASYS_MAX_EVENTS       8
#define OASYS_QR_MIN_VERSION   4    // the original sketch rendered QR version 4
#define OASYS_QR_MAX_VERSION   10   // 57x57 modules = QR_MAX_MODULES in the sketch
#define OASYS_MAX_BODY_BYTES   1536 // responses larger than this are rejected as malformed

enum OasysSessionKind : uint8_t { OASYS_SESSION_NONE = 0, OASYS_SESSION_ACTIVE, OASYS_SESSION_EXPIRED };
enum OasysEventType   : uint8_t { OASYS_EVT_VERIFIED = 0, OASYS_EVT_INVALID, OASYS_EVT_EXPIRED };

struct OasysEvent {
  char            id[OASYS_EVENT_ID_MAX + 1];
  OasysEventType  type;
  uint32_t        ageMs;
};

struct OasysState {
  OasysSessionKind kind;
  char             token[OASYS_TOKEN_MAX + 1];
  uint32_t         expiresInSec;
  uint8_t          eventCount;
  OasysEvent       events[OASYS_MAX_EVENTS];
};

// ───────────────────────── QR capacity ─────────────────────────
// Byte-mode capacity at error-correction level M (the level the Warden page uses), versions 1..10.
static inline int oasysQrVersionForLength(size_t len) {
  static const uint16_t cap[OASYS_QR_MAX_VERSION + 1] = {0, 14, 26, 42, 62, 84, 106, 122, 152, 180, 213};
  for (int v = 1; v <= OASYS_QR_MAX_VERSION; v++) {
    if (len <= cap[v]) return v < OASYS_QR_MIN_VERSION ? OASYS_QR_MIN_VERSION : v;
  }
  return 0;  // does not fit → caller must refuse (NOT truncate)
}

// ───────────────────────── response parsing ─────────────────────────
static inline bool oasysTokenIsSane(const char* t) {
  if (!t || !*t) return false;
  size_t n = strlen(t);
  if (n > OASYS_TOKEN_MAX) return false;
  for (size_t i = 0; i < n; i++) {
    unsigned char c = (unsigned char)t[i];
    if (c < 0x21 || c > 0x7E) return false;   // printable, no spaces/control chars
  }
  return true;
}

// Returns false for ANY malformed / unexpected response; `out` is then unusable.
static inline bool oasysParseState(const char* json, size_t len, OasysState& out) {
  memset(&out, 0, sizeof(out));
  if (!json || len == 0 || len > OASYS_MAX_BODY_BYTES) return false;

  JsonDocument doc;
  if (deserializeJson(doc, json, len)) return false;

  JsonObjectConst session = doc["session"].as<JsonObjectConst>();
  if (session.isNull()) return false;
  const char* st = session["state"] | "";

  if (strcmp(st, "active") == 0) {
    const char* token = session["token"] | "";
    JsonVariantConst exp = session["expiresInSec"];
    if (!oasysTokenIsSane(token)) return false;
    if (!exp.is<uint32_t>() || exp.as<uint32_t>() == 0) return false;
    out.kind = OASYS_SESSION_ACTIVE;
    strncpy(out.token, token, OASYS_TOKEN_MAX);
    out.expiresInSec = exp.as<uint32_t>();
  } else if (strcmp(st, "expired") == 0) {
    out.kind = OASYS_SESSION_EXPIRED;
  } else if (strcmp(st, "none") == 0) {
    out.kind = OASYS_SESSION_NONE;
  } else {
    return false;
  }

  JsonArrayConst events = doc["events"].as<JsonArrayConst>();
  if (!events.isNull()) {
    for (JsonVariantConst e : events) {
      if (out.eventCount >= OASYS_MAX_EVENTS) break;
      const char* id = e["id"] | "";
      const char* type = e["type"] | "";
      size_t idLen = strlen(id);
      if (idLen == 0 || idLen > OASYS_EVENT_ID_MAX) continue;
      OasysEventType t;
      if (strcmp(type, "verified") == 0) t = OASYS_EVT_VERIFIED;
      else if (strcmp(type, "invalid") == 0) t = OASYS_EVT_INVALID;
      else if (strcmp(type, "expired") == 0) t = OASYS_EVT_EXPIRED;
      else continue;  // unknown type: ignore (forward compatible)
      OasysEvent& dst = out.events[out.eventCount++];
      strncpy(dst.id, id, OASYS_EVENT_ID_MAX);
      dst.type = t;
      JsonVariantConst age = e["ageMs"];
      dst.ageMs = age.is<uint32_t>() ? age.as<uint32_t>() : 0xFFFFFFFFu;  // unknown age → treated as stale
    }
  }
  return true;
}

// ───────────────────────── display state machine ─────────────────────────
enum OasysBase : uint8_t {
  OASYS_BASE_CONNECTING = 0,
  OASYS_BASE_HOME,         // live QR
  OASYS_BASE_EXPIRED,      // session expired
  OASYS_BASE_NO_SESSION,   // no session today / not started
  OASYS_BASE_OFFLINE       // Wi-Fi / API unreachable
};

class OasysLogic {
 public:
  static const uint8_t  FAIL_THRESHOLD    = 3;      // consecutive failed polls before "offline"
  static const uint32_t EVENT_MAX_AGE_MS  = 12000;  // older scan events are never displayed
  static const uint8_t  SEEN_CAPACITY     = 16;
  static const uint8_t  QUEUE_CAPACITY    = 4;

  OasysLogic() { reset(); }

  void reset() {
    memset(this, 0, sizeof(*this));
  }

  // A poll succeeded and produced a valid state.
  void onPollOk(const OasysState& s, uint32_t nowMs) {
    failures_ = 0;
    hadSuccess_ = true;

    if (s.kind == OASYS_SESSION_ACTIVE) {
      if (kind_ != OASYS_SESSION_ACTIVE || strcmp(token_, s.token) != 0) {
        strncpy(token_, s.token, OASYS_TOKEN_MAX);
        token_[OASYS_TOKEN_MAX] = 0;
        qrPending_ = true;                       // token changed → re-render the QR (only then)
      }
      uint32_t secs = s.expiresInSec > 2000000u ? 2000000u : s.expiresInSec;
      expiresAtMs_ = nowMs + secs * 1000u;       // re-sync the local countdown to the server
      kind_ = OASYS_SESSION_ACTIVE;
    } else {
      kind_ = s.kind;
      token_[0] = 0;
      qrPending_ = false;
    }

    for (uint8_t i = 0; i < s.eventCount; i++) {
      const OasysEvent& e = s.events[i];
      if (seen(e.id)) continue;
      markSeen(e.id);
      // The very first successful poll only records what already happened (no replay at boot).
      if (baselineDone_ && e.ageMs <= EVENT_MAX_AGE_MS) enqueue(e.type);
    }
    baselineDone_ = true;
  }

  // Transport error, HTTP error, bad key, timeout, malformed body … all count the same.
  void onPollFail() {
    if (failures_ < 255) failures_++;
  }

  // Call every loop: switches to "expired" locally if the countdown ends before the next poll.
  void tick(uint32_t nowMs) {
    if (kind_ == OASYS_SESSION_ACTIVE && (int32_t)(nowMs - expiresAtMs_) >= 0) {
      kind_ = OASYS_SESSION_EXPIRED;
      token_[0] = 0;
      qrPending_ = false;
    }
  }

  OasysBase base() const {
    if (failures_ >= FAIL_THRESHOLD) return OASYS_BASE_OFFLINE;
    if (!hadSuccess_) return OASYS_BASE_CONNECTING;
    switch (kind_) {
      case OASYS_SESSION_ACTIVE:  return OASYS_BASE_HOME;
      case OASYS_SESSION_EXPIRED: return OASYS_BASE_EXPIRED;
      default:                    return OASYS_BASE_NO_SESSION;
    }
  }

  // True exactly once per new token. Copies it into `out`.
  bool takeQrChange(char* out, size_t cap) {
    if (!qrPending_ || kind_ != OASYS_SESSION_ACTIVE || cap == 0) return false;
    strncpy(out, token_, cap - 1);
    out[cap - 1] = 0;
    qrPending_ = false;
    return true;
  }

  bool resultActive(uint32_t nowMs) {
    if (resultOn_ && (int32_t)(nowMs - resultUntil_) >= 0) resultOn_ = false;
    return resultOn_;
  }

  // Pops the next scan result to display (only when none is currently showing).
  bool nextResult(uint32_t nowMs, uint32_t displayMs, OasysEventType& type) {
    if (resultActive(nowMs) || qCount_ == 0) return false;
    type = queue_[qHead_];
    qHead_ = (qHead_ + 1) % QUEUE_CAPACITY;
    qCount_--;
    resultOn_ = true;
    resultUntil_ = nowMs + displayMs;
    return true;
  }

  uint8_t consecutiveFailures() const { return failures_; }

 private:
  bool seen(const char* id) const {
    for (uint8_t i = 0; i < seenCount_; i++) if (strcmp(seen_[i], id) == 0) return true;
    return false;
  }
  void markSeen(const char* id) {
    strncpy(seen_[seenHead_], id, OASYS_EVENT_ID_MAX);
    seen_[seenHead_][OASYS_EVENT_ID_MAX] = 0;
    seenHead_ = (seenHead_ + 1) % SEEN_CAPACITY;
    if (seenCount_ < SEEN_CAPACITY) seenCount_++;
  }
  void enqueue(OasysEventType t) {
    if (qCount_ == QUEUE_CAPACITY) {            // full: drop the OLDEST, keep the newest
      qHead_ = (qHead_ + 1) % QUEUE_CAPACITY;
      qCount_--;
    }
    queue_[(qHead_ + qCount_) % QUEUE_CAPACITY] = t;
    qCount_++;
  }

  OasysSessionKind kind_;
  char             token_[OASYS_TOKEN_MAX + 1];
  uint32_t         expiresAtMs_;
  bool             qrPending_;
  bool             hadSuccess_;
  bool             baselineDone_;
  uint8_t          failures_;
  char             seen_[SEEN_CAPACITY][OASYS_EVENT_ID_MAX + 1];
  uint8_t          seenHead_, seenCount_;
  OasysEventType   queue_[QUEUE_CAPACITY];
  uint8_t          qHead_, qCount_;
  bool             resultOn_;
  uint32_t         resultUntil_;
};

// ───────────────────────── diagnostics (hardware-independent, no secrets) ─────────────────────────
// Internal error codes (HTTPClient's own codes are -1 … -11; real HTTP statuses are positive).
#define OASYS_ERR_BEGIN      (-100)  // http.begin() rejected the URL
#define OASYS_ERR_MALFORMED  (-101)  // body is not the expected JSON
#define OASYS_ERR_BODY       (-102)  // empty / oversized body
#define OASYS_ERR_NO_TRUST   (-103)  // https:// but no trust anchor configured (refused, never insecure by accident)
#define OASYS_ERR_NO_TIME    (-104)  // clock never synchronised → certificate dates cannot be checked
#define OASYS_ERR_NO_WIFI    (-105)

// Any clock earlier than this means "never synchronised" (an ESP32 without NTP reports ~1970).
#define OASYS_MIN_VALID_EPOCH 1704067200LL   // 2024-01-01 00:00:00 UTC

static inline bool oasysTimeIsValid(long long epochSeconds) { return epochSeconds >= OASYS_MIN_VALID_EPOCH; }

static inline bool oasysUrlIsHttps(const char* url) {
  return url && strncmp(url, "https://", 8) == 0;
}

// Human-readable, actionable explanation of a failed poll. `code` is an HTTP status (>0), an
// HTTPClient error (-1…-11) or one of the OASYS_ERR_* codes above.
static inline const char* oasysDescribeFailure(int code, bool https) {
  switch (code) {
    case 401: return "Device key rejected. OASYS_DEVICE_KEY must be identical to ESP32_DEVICE_KEY of the deployment you are calling.";
    case 403: return "Forbidden: something in front of the app (firewall / deployment protection) blocked the request.";
    case 404: return "Not found: wrong OASYS_BASE_URL, or the ESP32 integration is not deployed on that server.";
    case 429: return "Rate limited by the server/platform. Increase OASYS_POLL_INTERVAL_MS.";
    case 503: return "Server says device access is not configured: ESP32_DEVICE_KEY is missing or shorter than 24 characters in THAT deployment. On Vercel add it under Project Settings > Environment Variables (Production) and REDEPLOY.";
    case 504: return "Gateway timeout: the server function took too long (usually a slow or unreachable database).";
    case 301: case 302: case 303: case 307: case 308:
      return "Redirect (deliberately not followed, so the device key is never sent to another address). Put the final URL in OASYS_BASE_URL (exact scheme and host).";
    case -1:  return https
      ? "No HTTP response: the TCP/TLS connection failed (HTTPClient calls this 'connection refused'; it also covers DNS, a wrong clock and certificate problems). See the NTP/TLS lines above; set Tools > Core Debug Level to 'Error' for the exact mbedTLS reason."
      : "Could not connect to the server (wrong IP/port, server not listening on the LAN, or a firewall).";
    case -2: case -3: return "The connection broke while sending the request.";
    case -4:  return "Not connected to the server.";
    case -5:  return "The connection was lost while waiting for the reply.";
    case -8:  return "Not enough free memory for the connection (TLS needs roughly 40 KB of heap).";
    case -11: return "Connected and request sent, but no complete reply within the timeout. On Vercel this is usually a cold start or a slow database connection: raise OASYS_HTTPS_TIMEOUT_MS and check the function logs.";
    case OASYS_ERR_BEGIN:     return "http.begin() rejected the URL (check OASYS_BASE_URL).";
    case OASYS_ERR_MALFORMED: return "The reply is not the expected JSON (a proxy or error page?). Ignored.";
    case OASYS_ERR_BODY:      return "The reply body was empty or larger than the safety limit. Ignored.";
    case OASYS_ERR_NO_TRUST:  return "HTTPS URL but no trust anchor is configured (built-in roots disabled and no OASYS_ROOT_CA). Refusing to connect without certificate verification.";
    case OASYS_ERR_NO_TIME:   return "System time is not synchronised (NTP failed), so certificate dates cannot be checked. HTTPS request not attempted. Is UDP port 123 blocked on this network?";
    case OASYS_ERR_NO_WIFI:   return "Wi-Fi is not connected.";
    default: break;
  }
  if (code >= 500 && code < 600) return "Server error. Check the server logs (on Vercel: the function logs): database connection, missing environment variables, a crash.";
  if (code >= 400 && code < 500) return "The server rejected the request.";
  if (code >= 300 && code < 400) return "Unexpected redirect/other 3xx status.";
  return "Unexpected result.";
}

// Explains an mbedTLS error returned by WiFiClientSecure::lastError(). Returns nullptr when unknown.
static inline const char* oasysDescribeTlsError(int err) {
  switch (err) {
    case -0x2700: return "Certificate verification FAILED: untrusted CA, certificate expired / not yet valid (wrong clock), or host name mismatch.";
    case -0x7280: return "The server closed the connection during the TLS handshake.";
    case -0x6800: return "The TLS handshake timed out.";
    case -0x7780: return "The server sent a fatal TLS alert.";
    case -0x0050: return "The connection was reset by the server.";
    case -0x7F00:
    case -0x2880: return "Out of memory during the TLS handshake.";
    default: return nullptr;
  }
}
