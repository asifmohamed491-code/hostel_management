#pragma once
#include <Arduino.h>
#include <gfxfont.h>
struct DIYables_TFT_SPI { static uint16_t colorRGB(uint8_t r, uint8_t g, uint8_t b) { return ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3); } };
struct DIYables_ILI9488_SPI : DIYables_TFT_SPI {
  DIYables_ILI9488_SPI(int,int,int,int,int) {} void begin() {} void setRotation(int) {}
  void drawPixel(int,int,uint16_t) {} void fillRect(int,int,int,int,uint16_t) {} void drawRect(int,int,int,int,uint16_t) {}
  void drawFastHLine(int,int,int,uint16_t) {} void fillCircle(int,int,int,uint16_t) {} void drawLine(int,int,int,int,uint16_t) {}
  void setTextSize(int) {} void setTextColor(uint16_t) {} void setCursor(int,int) {} void print(const char*) {}
};
