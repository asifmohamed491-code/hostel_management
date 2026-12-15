#!/usr/bin/env bash
# verify_tls_chain.sh — checks that a server's LIVE certificate chain verifies against the root
# certificates the ESP32 firmware trusts (oasys_root_ca.h, or your OASYS_ROOT_CA).
# Needs only OpenSSL (Linux, macOS, WSL, or Git Bash on Windows) and network access to the server.
# It never needs, and never prints, your device key.
#
#   ./tools/verify_tls_chain.sh                      # host taken from OASYS_BASE_URL in oasys_config.h
#   ./tools/verify_tls_chain.sh oasys-hostel.vercel.app
#   ./tools/verify_tls_chain.sh myhost:8443 --ca my_root.pem
#
# Exit code: 0 = chain verifies · 1 = does NOT verify (the firmware would reject it) · 2 = could not run
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
SKETCH="$HERE/../OASYS-ESP32-TFT"
TARGET=""; CA_FILE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --ca) CA_FILE="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) TARGET="$1"; shift ;;
  esac
done
command -v openssl >/dev/null 2>&1 || { echo "ERROR: openssl not found (install OpenSSL, or use WSL / Git Bash)"; exit 2; }

if [ -z "$TARGET" ]; then
  url=$(grep -E '^[[:space:]]*#define[[:space:]]+OASYS_BASE_URL' "$SKETCH/oasys_config.h" 2>/dev/null | sed -E 's/.*"(.*)".*/\1/')
  [ -n "$url" ] || { echo "ERROR: pass a host, e.g. $0 oasys-hostel.vercel.app"; exit 2; }
  case "$url" in https://*) ;; *) echo "OASYS_BASE_URL is '$url' (plain HTTP): there is no TLS certificate to check."; exit 0 ;; esac
  TARGET=$(echo "$url" | sed -E 's#https://##; s#/.*##')
fi
HOST="${TARGET%%:*}"; PORT=443; case "$TARGET" in *:*) PORT="${TARGET##*:}" ;; esac

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
if [ -z "$CA_FILE" ]; then
  # extract the PEM blocks the firmware embeds
  # (the first BEGIN line shares a line with the C++ raw-string opener R"PEM( — strip everything before the marker)
  awk '/-----BEGIN CERTIFICATE-----/{p=1; sub(/.*-----BEGIN CERTIFICATE-----/, "-----BEGIN CERTIFICATE-----")} p{print} /-----END CERTIFICATE-----/{p=0}' "$SKETCH/oasys_root_ca.h" > "$TMP/roots.pem"
  CA_FILE="$TMP/roots.pem"; CA_DESC="built-in roots from oasys_root_ca.h"
else CA_DESC="$CA_FILE"; fi
[ -s "$CA_FILE" ] || { echo "ERROR: no CA certificates found in $CA_FILE"; exit 2; }

echo "== Trust anchors the firmware uses ($CA_DESC) =="
awk -v d="$TMP" '/-----BEGIN CERTIFICATE-----/{n++; f=d "/ca" n ".pem"} f{print > f} /-----END CERTIFICATE-----/{close(f); f=""}' "$CA_FILE"
for f in "$TMP"/ca*.pem; do openssl x509 -in "$f" -noout -subject -enddate -fingerprint -sha256 | sed 's/^/   /' | paste -sd' ' | sed 's/  */ /g'; done

echo; echo "== Fetching the live chain from $HOST:$PORT =="
openssl s_client -connect "$HOST:$PORT" -servername "$HOST" -showcerts </dev/null > "$TMP/s_client.txt" 2>"$TMP/s_client.err"
if ! grep -q "BEGIN CERTIFICATE" "$TMP/s_client.txt"; then echo "ERROR: could not connect / no certificate received:"; head -5 "$TMP/s_client.err"; exit 2; fi
awk -v d="$TMP" '/-----BEGIN CERTIFICATE-----/{n++; f=d "/srv" n ".pem"} f{print > f} /-----END CERTIFICATE-----/{close(f); f=""}' "$TMP/s_client.txt"
N=$(ls "$TMP"/srv*.pem | wc -l | tr -d ' ')
echo "Server sent $N certificate(s):"
for i in $(seq 1 "$N"); do
  echo "  [$i] $(openssl x509 -in "$TMP/srv$i.pem" -noout -subject | sed 's/subject=//')"
  echo "      issuer : $(openssl x509 -in "$TMP/srv$i.pem" -noout -issuer | sed 's/issuer=//')"
  echo "      valid  : $(openssl x509 -in "$TMP/srv$i.pem" -noout -startdate -enddate | sed 's/not//; s/=/ /' | paste -sd' ')   key: $(openssl x509 -in "$TMP/srv$i.pem" -noout -text | grep -m1 'Public Key Algorithm' | sed 's/^ *//')"
done
grep -m1 "Protocol  *:" "$TMP/s_client.txt" | sed 's/^/Negotiated: /'; grep -m1 "Cipher    *:" "$TMP/s_client.txt" | sed 's/^/Negotiated: /'

echo; echo "== Verification against the firmware's trust anchors (hostname: $HOST) =="
: > "$TMP/inter.pem"; for i in $(seq 2 "$N"); do cat "$TMP/srv$i.pem" >> "$TMP/inter.pem"; done
if openssl verify -show_chain -CAfile "$CA_FILE" -untrusted "$TMP/inter.pem" -verify_hostname "$HOST" "$TMP/srv1.pem" > "$TMP/verify.txt" 2>&1; then
  sed 's/^/   /' "$TMP/verify.txt"
  echo; echo "RESULT: PASS - this chain verifies against the roots the firmware trusts (valid dates, host name matches)."
  exit 0
else
  sed 's/^/   /' "$TMP/verify.txt"
  echo; echo "RESULT: FAIL - the firmware would REJECT this server (error above)."
  echo "  - 'unable to get local issuer certificate' / 'self-signed' : the chain ends in a root that is NOT in oasys_root_ca.h."
  echo "    Put that root's PEM into OASYS_ROOT_CA in oasys_config.h (only after verifying its fingerprint from the CA's own site)."
  echo "  - 'certificate has expired' / 'not yet valid' : fix the server certificate (or this PC's clock)."
  echo "  - 'Hostname mismatch' : OASYS_BASE_URL does not match the certificate's names."
  exit 1
fi
