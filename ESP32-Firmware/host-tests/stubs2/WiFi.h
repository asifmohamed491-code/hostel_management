#pragma once
#include <Arduino.h>
#define WL_CONNECTED 3
#define WIFI_STA 1
struct WiFiClass { int status(){return 3;} void begin(const char*, const char*){} void disconnect(){} void mode(int){} void persistent(bool){} void setAutoReconnect(bool){} };
extern WiFiClass WiFi;
class WiFiClient { public: virtual ~WiFiClient(){} };
