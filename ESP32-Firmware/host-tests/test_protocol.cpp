#include <cstdio>
#include <cstring>
#include <string>
#include "oasys_protocol.h"
static int passed = 0, failed = 0;
#define CHECK(name, cond) do { bool ok_ = (cond); ok_ ? passed++ : failed++; printf("%s  %s\n", ok_ ? "PASS" : "FAIL", name); } while (0)
static bool parse(const std::string& s, OasysState& o) { return oasysParseState(s.c_str(), s.size(), o); }
static const char* TOK = "OASYS-473A21D41B8D9E211F1172532BA127D5-1797149472000";
static OasysState active(const char* tok, uint32_t secs = 10800) { OasysState s; memset(&s, 0, sizeof s); s.kind = OASYS_SESSION_ACTIVE; strcpy(s.token, tok); s.expiresInSec = secs; return s; }
static void addEv(OasysState& s, const char* id, OasysEventType t, uint32_t age) { OasysEvent& e = s.events[s.eventCount++]; strcpy(e.id, id); e.type = t; e.ageMs = age; }

int main() {
  printf("== QR capacity ==\n");
  CHECK("52-byte token → version 4 (what the original sketch used)", oasysQrVersionForLength(52) == 4);
  CHECK("62 bytes (v4-M limit) → 4", oasysQrVersionForLength(62) == 4);
  CHECK("63 bytes → 5 (grows instead of truncating)", oasysQrVersionForLength(63) == 5);
  CHECK("106 → 6, 107 → 7", oasysQrVersionForLength(106) == 6 && oasysQrVersionForLength(107) == 7);
  CHECK("213 bytes (v10-M limit) → 10", oasysQrVersionForLength(213) == 10);
  CHECK("214 bytes → 0 (refused, never truncated)", oasysQrVersionForLength(214) == 0);

  printf("\n== Response parsing (valid) ==\n");
  OasysState s;
  std::string ok = std::string("{\"serverTime\":\"2026-12-13T08:11:12.000Z\",\"session\":{\"state\":\"active\",\"token\":\"") + TOK + "\",\"expiresInSec\":10800},\"events\":[{\"id\":\"6b1e53209b01506ce772a1ef\",\"type\":\"verified\",\"ageMs\":120}]}";
  CHECK("active response parses", parse(ok, s) && s.kind == OASYS_SESSION_ACTIVE);
  CHECK("token copied intact (52 chars)", strcmp(s.token, TOK) == 0 && strlen(s.token) == 52);
  CHECK("expiresInSec read", s.expiresInSec == 10800);
  CHECK("one verified event with age", s.eventCount == 1 && s.events[0].type == OASYS_EVT_VERIFIED && s.events[0].ageMs == 120 && strcmp(s.events[0].id, "6b1e53209b01506ce772a1ef") == 0);
  CHECK("expired state parses, no token", parse("{\"session\":{\"state\":\"expired\"},\"events\":[]}", s) && s.kind == OASYS_SESSION_EXPIRED && s.token[0] == 0);
  CHECK("none state parses", parse("{\"session\":{\"state\":\"none\"},\"events\":[]}", s) && s.kind == OASYS_SESSION_NONE);
  CHECK("missing events array is fine", parse("{\"session\":{\"state\":\"none\"}}", s) && s.eventCount == 0);
  CHECK("unknown extra fields ignored", parse("{\"x\":1,\"session\":{\"state\":\"none\",\"new\":true},\"events\":[]}", s));

  printf("\n== Response parsing (malformed → rejected safely) ==\n");
  CHECK("empty body", !oasysParseState("", 0, s));
  CHECK("null pointer", !oasysParseState(nullptr, 5, s));
  CHECK("not JSON", !parse("<html>502 Bad Gateway</html>", s));
  CHECK("truncated JSON", !parse("{\"session\":{\"state\":\"act", s));
  CHECK("JSON array instead of object", !parse("[1,2,3]", s));
  CHECK("missing session", !parse("{\"events\":[]}", s));
  CHECK("session is a string", !parse("{\"session\":\"active\"}", s));
  CHECK("unknown state", !parse("{\"session\":{\"state\":\"banana\"}}", s));
  CHECK("active without token", !parse("{\"session\":{\"state\":\"active\",\"expiresInSec\":5}}", s));
  CHECK("active with empty token", !parse("{\"session\":{\"state\":\"active\",\"token\":\"\",\"expiresInSec\":5}}", s));
  CHECK("token with a space", !parse("{\"session\":{\"state\":\"active\",\"token\":\"AB CD\",\"expiresInSec\":5}}", s));
  CHECK("token with control char", !parse("{\"session\":{\"state\":\"active\",\"token\":\"AB\\u0007CD\",\"expiresInSec\":5}}", s));
  CHECK("token numeric, not string", !parse("{\"session\":{\"state\":\"active\",\"token\":12345,\"expiresInSec\":5}}", s));
  CHECK("token 96 chars (too long) rejected, not truncated", !parse(std::string("{\"session\":{\"state\":\"active\",\"token\":\"") + std::string(96, 'A') + "\",\"expiresInSec\":5}}", s));
  CHECK("token 95 chars accepted", parse(std::string("{\"session\":{\"state\":\"active\",\"token\":\"") + std::string(95, 'A') + "\",\"expiresInSec\":5}}", s) && strlen(s.token) == 95);
  CHECK("expiresInSec missing", !parse(std::string("{\"session\":{\"state\":\"active\",\"token\":\"") + TOK + "\"}}", s));
  CHECK("expiresInSec = 0", !parse(std::string("{\"session\":{\"state\":\"active\",\"token\":\"") + TOK + "\",\"expiresInSec\":0}}", s));
  CHECK("expiresInSec negative", !parse(std::string("{\"session\":{\"state\":\"active\",\"token\":\"") + TOK + "\",\"expiresInSec\":-5}}", s));
  CHECK("expiresInSec is a string", !parse(std::string("{\"session\":{\"state\":\"active\",\"token\":\"") + TOK + "\",\"expiresInSec\":\"99\"}}", s));
  CHECK("body over 1536 bytes rejected", !parse(std::string("{\"session\":{\"state\":\"none\"},\"pad\":\"") + std::string(1600, 'x') + "\"}", s));
  CHECK("unknown event type skipped, others kept", parse("{\"session\":{\"state\":\"none\"},\"events\":[{\"id\":\"a1\",\"type\":\"nuke\",\"ageMs\":1},{\"id\":\"a2\",\"type\":\"invalid\",\"ageMs\":2}]}", s) && s.eventCount == 1 && s.events[0].type == OASYS_EVT_INVALID);
  CHECK("event with over-long id skipped", parse(std::string("{\"session\":{\"state\":\"none\"},\"events\":[{\"id\":\"") + std::string(40, 'f') + "\",\"type\":\"verified\",\"ageMs\":1}]}", s) && s.eventCount == 0);
  CHECK("event without id skipped", parse("{\"session\":{\"state\":\"none\"},\"events\":[{\"type\":\"verified\",\"ageMs\":1}]}", s) && s.eventCount == 0);
  CHECK("event without ageMs → treated as stale", parse("{\"session\":{\"state\":\"none\"},\"events\":[{\"id\":\"z\",\"type\":\"verified\"}]}", s) && s.events[0].ageMs == 0xFFFFFFFFu);
  { std::string many = "{\"session\":{\"state\":\"none\"},\"events\":["; for (int i = 0; i < 20; i++) { many += "{\"id\":\"e" + std::to_string(i) + "\",\"type\":\"verified\",\"ageMs\":1}"; if (i < 19) many += ","; } many += "]}";
    CHECK("more than 8 events: capped at 8, no overflow", parse(many, s) && s.eventCount == OASYS_MAX_EVENTS); }

  printf("\n== Logic: connect / offline ==\n");
  { OasysLogic L; uint32_t t = 1000;
    CHECK("boot → CONNECTING", L.base() == OASYS_BASE_CONNECTING);
    L.onPollFail(); L.onPollFail();
    CHECK("2 failures still CONNECTING (Wi-Fi may be associating)", L.base() == OASYS_BASE_CONNECTING);
    L.onPollFail();
    CHECK("3 failures → OFFLINE", L.base() == OASYS_BASE_OFFLINE);
    L.onPollOk(active(TOK), t);
    CHECK("recovery → HOME and failures reset", L.base() == OASYS_BASE_HOME && L.consecutiveFailures() == 0);
    L.onPollFail(); L.onPollFail();
    CHECK("2 blips after success do not flip to OFFLINE", L.base() == OASYS_BASE_HOME);
    L.onPollOk(active(TOK), t + 2000); L.onPollFail();
    CHECK("a success resets the failure streak", L.consecutiveFailures() == 1); }

  printf("\n== Logic: QR change detection (no pointless regeneration) ==\n");
  { OasysLogic L; char buf[OASYS_TOKEN_MAX + 1]; uint32_t t = 5000;
    L.onPollOk(active(TOK), t);
    CHECK("first token → takeQrChange true, correct payload", L.takeQrChange(buf, sizeof buf) && strcmp(buf, TOK) == 0);
    CHECK("not reported twice", !L.takeQrChange(buf, sizeof buf));
    L.onPollOk(active(TOK), t + 2000); L.onPollOk(active(TOK), t + 4000);
    CHECK("same token on later polls → NO regeneration", !L.takeQrChange(buf, sizeof buf));
    L.onPollOk(active("OASYS-NEWTOKEN-1"), t + 6000);
    CHECK("changed token → regenerated once with the NEW payload", L.takeQrChange(buf, sizeof buf) && strcmp(buf, "OASYS-NEWTOKEN-1") == 0 && !L.takeQrChange(buf, sizeof buf));
    OasysState ex; memset(&ex, 0, sizeof ex); ex.kind = OASYS_SESSION_EXPIRED;
    L.onPollOk(ex, t + 8000);
    CHECK("server says expired → EXPIRED, no QR change reported", L.base() == OASYS_BASE_EXPIRED && !L.takeQrChange(buf, sizeof buf));
    OasysState none; memset(&none, 0, sizeof none); none.kind = OASYS_SESSION_NONE;
    L.onPollOk(none, t + 10000);
    CHECK("then none → NO_SESSION", L.base() == OASYS_BASE_NO_SESSION);
    L.onPollOk(active("OASYS-NEWTOKEN-1"), t + 12000);
    CHECK("session back (even same token string) → QR re-rendered", L.base() == OASYS_BASE_HOME && L.takeQrChange(buf, sizeof buf)); }

  printf("\n== Logic: local expiry countdown ==\n");
  { OasysLogic L; char buf[OASYS_TOKEN_MAX + 1];
    L.onPollOk(active(TOK, 10), 1000); L.takeQrChange(buf, sizeof buf);
    L.tick(10999); CHECK("1 ms before expiry → still HOME", L.base() == OASYS_BASE_HOME);
    L.tick(11000); CHECK("at expiry → EXPIRED even without a poll", L.base() == OASYS_BASE_EXPIRED);
    CHECK("no QR reported after local expiry", !L.takeQrChange(buf, sizeof buf)); }
  { OasysLogic L; uint32_t t0 = 0xFFFFFFF0u;  // millis() about to wrap
    L.onPollOk(active(TOK, 10), t0);
    L.tick(t0 + 5000u); CHECK("millis() wraparound: 5 s later still HOME", L.base() == OASYS_BASE_HOME);
    L.tick(t0 + 10000u); CHECK("millis() wraparound: expires at the right time", L.base() == OASYS_BASE_EXPIRED); }

  printf("\n== Logic: scan events ==\n");
  { OasysLogic L; OasysEventType ty; uint32_t t = 100000;
    OasysState s1 = active(TOK); addEv(s1, "e1", OASYS_EVT_VERIFIED, 500);
    L.onPollOk(s1, t);
    CHECK("events present at boot are NOT replayed", !L.nextResult(t, 4000, ty));
    OasysState s2 = active(TOK); addEv(s2, "e1", OASYS_EVT_VERIFIED, 2500); addEv(s2, "e2", OASYS_EVT_VERIFIED, 300);
    L.onPollOk(s2, t + 2000);
    CHECK("new event e2 → shown as VERIFIED", L.nextResult(t + 2000, 4000, ty) && ty == OASYS_EVT_VERIFIED);
    CHECK("result is active for the configured time", L.resultActive(t + 5999) && !L.resultActive(t + 6000));
    OasysState s3 = active(TOK); addEv(s3, "e2", OASYS_EVT_VERIFIED, 2300);
    L.onPollOk(s3, t + 4000);
    CHECK("same event id on later polls is never shown again", !L.nextResult(t + 7000, 4000, ty)); }
  { OasysLogic L; OasysEventType ty; uint32_t t = 0;
    L.onPollOk(active(TOK), t);
    OasysState s = active(TOK); addEv(s, "old", OASYS_EVT_INVALID, 12001);
    L.onPollOk(s, t + 2000);
    CHECK("event older than 12 s ignored", !L.nextResult(t + 2000, 4000, ty));
    OasysState s2 = active(TOK); addEv(s2, "edge", OASYS_EVT_INVALID, 12000);
    L.onPollOk(s2, t + 4000);
    CHECK("event exactly 12 s old still shown", L.nextResult(t + 4000, 4000, ty) && ty == OASYS_EVT_INVALID); }
  { OasysLogic L; OasysEventType ty; uint32_t t = 0;
    L.onPollOk(active(TOK), t);
    OasysState s = active(TOK); addEv(s, "a", OASYS_EVT_VERIFIED, 100); addEv(s, "b", OASYS_EVT_INVALID, 90);
    L.onPollOk(s, t + 2000);
    bool a = L.nextResult(t + 2000, 4000, ty); bool aV = (ty == OASYS_EVT_VERIFIED);
    bool blocked = !L.nextResult(t + 3000, 4000, ty);
    bool b = L.nextResult(t + 6000, 4000, ty); bool bI = (ty == OASYS_EVT_INVALID);
    CHECK("two events are shown one after another, in order, none lost", a && aV && blocked && b && bI); }
  { OasysLogic L; OasysEventType ty; uint32_t t = 0;
    L.onPollOk(active(TOK), t);
    OasysState s = active(TOK);
    addEv(s, "1", OASYS_EVT_INVALID, 10); addEv(s, "2", OASYS_EVT_INVALID, 10); addEv(s, "3", OASYS_EVT_INVALID, 10); addEv(s, "4", OASYS_EVT_INVALID, 10); addEv(s, "5", OASYS_EVT_VERIFIED, 10); addEv(s, "6", OASYS_EVT_EXPIRED, 10);
    L.onPollOk(s, t + 2000);
    int shown = 0; OasysEventType last = OASYS_EVT_INVALID; uint32_t now = t + 2000;
    while (L.nextResult(now, 1000, ty)) { shown++; last = ty; now += 1000; }
    CHECK("queue holds 4; overflow drops the OLDEST, keeps the newest", shown == 4 && last == OASYS_EVT_EXPIRED); }
  { OasysLogic L; OasysEventType ty; uint32_t t = 0;
    L.onPollOk(active(TOK), t);
    for (int i = 0; i < 40; i++) { OasysState s = active(TOK); char id[8]; snprintf(id, sizeof id, "x%d", i); addEv(s, id, OASYS_EVT_VERIFIED, 10); L.onPollOk(s, t + 2000 * (i + 1)); L.nextResult(t + 2000 * (i + 1), 1, ty); }
    OasysState s = active(TOK); addEv(s, "x39", OASYS_EVT_VERIFIED, 10); addEv(s, "brandnew", OASYS_EVT_EXPIRED, 10);
    L.onPollOk(s, t + 100000);
    CHECK("recent ids remembered across 40 polls; new id still detected", L.nextResult(t + 100000, 1000, ty) && ty == OASYS_EVT_EXPIRED && !L.nextResult(t + 110000, 1000, ty)); }
  { OasysLogic L; OasysEventType ty; uint32_t t = 0;
    L.onPollOk(active(TOK), t); L.onPollFail(); L.onPollFail(); L.onPollFail();
    OasysState s = active(TOK); addEv(s, "late", OASYS_EVT_VERIFIED, 60000);
    L.onPollOk(s, t + 20000);
    CHECK("after an outage, events from before it (old age) are not replayed", !L.nextResult(t + 20000, 4000, ty) && L.base() == OASYS_BASE_HOME); }
  printf("\n%d passed, %d failed\n", passed, failed);
  return failed ? 1 : 0;
}
