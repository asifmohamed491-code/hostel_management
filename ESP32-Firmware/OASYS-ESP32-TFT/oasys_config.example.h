// oasys_config.example.h
// Copy this file as "oasys_config.h" and fill in your PRIVATE values.
// Keep oasys_config.h out of Git. Never commit real Wi-Fi passwords or device keys.

#pragma once

// ---- Wi-Fi ----
// ESP32 supports 2.4 GHz Wi-Fi only.
#define OASYS_WIFI_SSID      "YOUR_WIFI_SSID"
#define OASYS_WIFI_PASSWORD  "YOUR_WIFI_PASSWORD"

// ---- OASYS backend ----
// Use the deployed backend URL without a trailing slash.
#define OASYS_BASE_URL       "https://oasys-hostel.vercel.app"

// ---- Device authentication ----
// Must match ESP32_DEVICE_KEY configured in the Vercel Production environment.
#define OASYS_DEVICE_KEY     "PASTE_THE_ESP32_DEVICE_KEY_HERE"

// ---- HTTPS / TLS ----
// Use the built-in trust anchors from oasys_root_ca.h.
// This firmware includes ISRG Root X1, ISRG Root X2, and Google Trust Services GTS Root R1.
#define OASYS_USE_BUILTIN_ROOTS  1
#define OASYS_ALLOW_INSECURE_TLS 0

// IMPORTANT:
// Do NOT define OASYS_ROOT_CA here. Defining it overrides the built-in trust anchors.
// Do not enable insecure TLS for normal use.

// ---- NTP time synchronization ----
// HTTPS certificate validation requires the ESP32 clock to be correct.
#define OASYS_NTP_SERVER_1   "pool.ntp.org"
#define OASYS_NTP_SERVER_2   "time.google.com"
#define OASYS_NTP_SERVER_3   "time.cloudflare.com"
#define OASYS_NTP_TIMEOUT_MS 15000

// ---- Network timing ----
#define OASYS_POLL_INTERVAL_MS         2000
#define OASYS_RESULT_DISPLAY_MS        4000
#define OASYS_HTTP_CONNECT_TIMEOUT_MS  3000
#define OASYS_HTTP_TIMEOUT_MS          4000
#define OASYS_HTTPS_CONNECT_TIMEOUT_MS 10000
#define OASYS_HTTPS_TIMEOUT_MS         10000
#define OASYS_TLS_HANDSHAKE_TIMEOUT_S  20
#define OASYS_WIFI_RETRY_MS            10000
#define OASYS_BOOT_SPLASH_MS           1200
#define OASYS_NET_TASK_STACK           16384

// ---- Serial test commands ----
// 1 = enabled; 0 = disabled.
#define OASYS_SERIAL_TEST_COMMANDS 1
