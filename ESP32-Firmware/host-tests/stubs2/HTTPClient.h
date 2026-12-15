#pragma once
#include <WiFiClientSecure.h>
class HTTPClient { public: bool begin(WiFiClient&, String){return true;} void setConnectTimeout(int){} void setTimeout(int){} void addHeader(const String&, const String&){} int GET(){return 200;} int getSize(){return -1;} String getString(){return String();} void end(){} };
