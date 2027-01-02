#!/usr/bin/env bash
set -euo pipefail

GATEWAY_NEXT_OUT="/home/bakhtiari/eshragh-next-web/out-gateway"
LIVE_NEXT_DIR="/var/www/eshragh-next"

if [[ ! -f "$GATEWAY_NEXT_OUT/admin/index.html" || ! -f "$GATEWAY_NEXT_OUT/dashboard/index.html" ]]; then
  echo "ERROR: Gateway static export missing under $GATEWAY_NEXT_OUT"
  exit 1
fi

echo "=== [1/3] Switching /var/www/eshragh-next -> GATEWAY MODE ==="
rm -rf "${LIVE_NEXT_DIR}.prev"
if [[ -d "$LIVE_NEXT_DIR" ]]; then
  mv "$LIVE_NEXT_DIR" "${LIVE_NEXT_DIR}.prev"
fi
mkdir -p "$LIVE_NEXT_DIR"
cp -a "$GATEWAY_NEXT_OUT/." "$LIVE_NEXT_DIR/"
chown -R www-data:www-data "$LIVE_NEXT_DIR"
chmod -R a+rX "$LIVE_NEXT_DIR"
echo "  Switched cleanly (previous bundle backed up to ${LIVE_NEXT_DIR}.prev)"

echo "=== [2/3] Verifying live HTTP routes ==="
for ep in "/next/admin/" "/next/dashboard/" "/api/v1/admin/policy" "/api/health"; do
  code="$(curl -sS --max-time 15 -o /dev/null -w "%{http_code}" -H "Host: masalname.ir" "http://127.0.0.1${ep}" || echo "000")"
  echo "  GET ${ep} -> HTTP ${code}"
  if [[ "$code" != "200" ]]; then
    echo "ERROR: ${ep} returned HTTP ${code}"
    exit 1
  fi
done

echo "=== [3/3] Checking embedded gateway mode in /var/www/eshragh-next ==="
if grep -rq 'return"gateway"' "$LIVE_NEXT_DIR/_next/static/chunks/" && grep -rq '"/api/v1/admin"' "$LIVE_NEXT_DIR/_next/static/chunks/"; then
  echo "  OK: Embedded gateway mode (same-origin /api/v1/*) verified."
else
  echo "  WARNING: Could not verify embedded gateway mode in static chunks."
fi

echo "SUCCESS: https://masalname.ir/next/ is now running in live GATEWAY mode!"
