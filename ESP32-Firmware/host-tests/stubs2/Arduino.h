#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <stdarg.h>
#include <string.h>
#include <math.h>
#include <string>
#define PROGMEM
#define F(x) (x)
#define pgm_read_byte(a) (*(const uint8_t*)(a))
#define pgm_read_word(a) (*(const uint16_t*)(a))
#define pgm_read_dword(a) (*(const uint32_t*)(a))
#define pgm_read_pointer(a) (*(void* const*)(a))
#define HIGH 1
#define LOW 0
#define OUTPUT 1
typedef bool boolean; typedef uint8_t byte;
extern uint32_t g_now; inline unsigned long millis() { return g_now; }
extern int g_pin[64]; extern int g_pinWrites[64]; extern int g_buzzRising;
inline void pinMode(uint8_t, uint8_t) {}
inline void digitalWrite(uint8_t p, uint8_t v) { if (p == 22 && v == 1 && g_pin[22] == 0) g_buzzRising++; g_pin[p] = v; g_pinWrites[p]++; }
#ifndef min
#define min(a,b) ((a)<(b)?(a):(b))
#define max(a,b) ((a)>(b)?(a):(b))
#endif
#define _swap_int16_t(a, b) { int16_t t = a; a = b; b = t; }
class __FlashStringHelper;
class String { public: std::string s; String(){} String(const char* c):s(c?c:""){} String operator+(const char* c) const { String r(*this); r.s += c; return r; } String operator+(const String& o) const { String r(*this); r.s += o.s; return r; } bool startsWith(const char* p) const { return s.rfind(p,0)==0; } const char* c_str() const { return s.c_str(); } size_t length() const { return s.size(); } };
class Print { public: virtual size_t write(uint8_t)=0; size_t print(const char* s){ size_t n=0; while(*s) n+=write((uint8_t)*s++); return n; } size_t print(char c){ return write(c);} size_t print(int){return 0;} size_t print(unsigned){return 0;}
  size_t println(const char* s){ size_t n = print(s); write('\n'); return n+1; } size_t println(){ write('\n'); return 1; }
  size_t printf(const char* f, ...) __attribute__((format(printf,2,3))) { char b[256]; va_list a; va_start(a,f); int n=vsnprintf(b,sizeof b,f,a); va_end(a); print(b); return n; } virtual ~Print(){} };
struct HardwareSerial : public Print { std::string out, in; void begin(unsigned long){} int available(){return (int)in.size();} int read(){ if(in.empty()) return -1; int c=(unsigned char)in[0]; in.erase(0,1); return c; } size_t write(uint8_t c){ out.push_back((char)c); return 1; } };
extern HardwareSerial Serial;
class Stream : public Print {};
#include <freertos_shim.h>
