#ifndef POPPINS_FONTS_H
#define POPPINS_FONTS_H

#include <Arduino.h>

// Include the existing GFX font definitions from Adafruit_GFX
#include <gfxfont.h>

// Include the exact files present in your sketch folder
#if __has_include("Poppins_Regular9pt7b.h")
  #include "Poppins_Regular9pt7b.h"
  #define HAS_POPPINS_REGULAR 1
#else
  #define HAS_POPPINS_REGULAR 0
#endif

#if __has_include("Poppins_Medium12pt7b.h")
  #include "Poppins_Medium12pt7b.h"
  #define HAS_POPPINS_MEDIUM 1
#else
  #define HAS_POPPINS_MEDIUM 0
#endif

#if __has_include("Poppins_SemiBold14pt7b.h")
  #include "Poppins_SemiBold14pt7b.h"
  #define HAS_POPPINS_SEMIBOLD 1
#else
  #define HAS_POPPINS_SEMIBOLD 0
#endif

#endif // POPPINS_FONTS_H