#pragma once
#include <Arduino.h>
struct SPISettings { SPISettings(uint32_t=0,uint8_t=0,uint8_t=0){} };
#define SPI_MODE0 0
struct SPIClass { void begin(int8_t=-1,int8_t=-1,int8_t=-1,int8_t=-1){} void beginTransaction(SPISettings){} void endTransaction(){} uint8_t transfer(uint8_t v){return v;} void transfer(void*,size_t){} void transferBytes(const uint8_t*,uint8_t*,uint32_t){} void writeBytes(const uint8_t*,uint32_t){} void write(uint8_t){} void write16(uint16_t){} void setFrequency(uint32_t){} void setDataMode(uint8_t){} void setBitOrder(uint8_t){} };
extern SPIClass SPI;
