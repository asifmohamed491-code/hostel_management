# Decodes the QR matrices that the firmware code built during the host tests, with an independent
# reader (OpenCV), and checks they equal the expected tokens. Needs: pip install opencv-python-headless numpy
import sys, subprocess
import cv2, numpy as np
def dec(p):
    d = open(p, "rb").read().split(b"\n", 3); w, h = map(int, d[1].split())
    return cv2.QRCodeDetector().detectAndDecode(np.frombuffer(d[3], dtype=np.uint8).reshape(h, w))[0]
ok = True
for path, want in [("out/sketch_qr.pgm", "OASYS-25B80041D317AAF8281AE6CFFD21ABA6-1797179492000"), ("out/sketch_qr2.pgm", "OASYS-AAAABBBBCCCCDDDDEEEEFFFF00001111-1797199999999")]:
    got = dec(path); good = got == want; ok &= good
    print(("PASS" if good else "FAIL"), f"{path} decodes to the expected token ({got[:24]}...)")
for n in (52, 62, 63, 106, 150, 213):
    p = "OASYS-" + "AB12CD34" * 40; p = p[:n]
    out = subprocess.run(["./qrgen", p, "out/q.pgm"], capture_output=True, text=True).stdout
    good = out.startswith("OK") and dec("out/q.pgm") == p; ok &= good
    print(("PASS" if good else "FAIL"), f"{n}-byte payload → {out.strip()}")
too = subprocess.run(["./qrgen", "F" * 214, "out/q.pgm"], capture_output=True, text=True).stdout.strip()
good = too == "TOO_LONG"; ok &= good; print(("PASS" if good else "FAIL"), "214-byte payload is refused (never truncated):", too)
sys.exit(0 if ok else 1)
