// Mirrors the sketch's Ricmoo path: pick version → qrcode_initText(ECC_MEDIUM) → render like drawQrPanel()
extern "C" {
#include "qrcode.h"
}
#include <cstdio>
#include <cstring>
#include <vector>
#include "oasys_protocol.h"
int main(int argc, char** argv) {
  const char* payload = argv[1];
  int v = oasysQrVersionForLength(strlen(payload));
  if (!v) { printf("TOO_LONG\n"); return 3; }
  static uint8_t buf[407];
  if (qrcode_getBufferSize(v) > sizeof(buf)) { printf("BUFFER_TOO_SMALL\n"); return 4; }
  QRCode q;
  int8_t rc = qrcode_initText(&q, buf, v, ECC_MEDIUM, payload);
  if (rc != 0) { printf("INIT_FAILED rc=%d v=%d\n", rc, v); return 5; }
  int n = q.size;
  // identical geometry to drawQrPanel(): BOX 250, ms=(250-20)/n, centred; white background; black modules
  const int BOX = 250; int ms = (BOX - 20) / n; if (ms < 1) ms = 1; int w = n * ms; int off = (BOX - w) / 2;
  std::vector<unsigned char> img(BOX * BOX, 255);
  for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) if (qrcode_getModule(&q, x, y))
    for (int dy = 0; dy < ms; dy++) for (int dx = 0; dx < ms; dx++) img[(off + y * ms + dy) * BOX + off + x * ms + dx] = 0;
  FILE* f = fopen(argv[2], "wb"); fprintf(f, "P5\n%d %d\n255\n", BOX, BOX); fwrite(img.data(), 1, img.size(), f); fclose(f);
  printf("OK version=%d modules=%d moduleSizePx=%d renderedPx=%d\n", v, n, ms, w);
  return 0;
}
