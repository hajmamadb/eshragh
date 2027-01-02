#!/usr/bin/env bash
set -euo pipefail

MODE="${1:---status}"
NGINX_SITE="/etc/nginx/sites-available/masalname"
ROOT_NEXT_DIR="/var/www/eshragh-root"
MARKER_COMMENT="# eshragh-strangler-cutover-active"

show_status() {
  echo "=== Strangler Fig Cutover Status ==="
  if grep -q "$MARKER_COMMENT" "$NGINX_SITE" 2>/dev/null; then
    echo "  Root (/): CUTOVER ACTIVE -> Next.js ($ROOT_NEXT_DIR)"
  else
    echo "  Root (/): LEGACY ACTIVE -> Node/Express (127.0.0.1:6510)"
  fi
  echo "  Subpath (/next/): /var/www/eshragh-next"
  echo "  Enterprise API (/api/v1/): YARP Gateway (127.0.0.1:5000)"
  echo "  Latest Nginx backups:"
  ls -lt /etc/nginx/sites-available/masalname.bak.* 2>/dev/null | head -n 5 || echo "    (none)"
}

case "$MODE" in
  --status)
    show_status
    ;;
  --cutover)
    if [[ ! -f "$ROOT_NEXT_DIR/dashboard/index.html" ]]; then
      echo "ERROR: Root-path Next.js static export missing at $ROOT_NEXT_DIR"
      echo "Build apps/web with NEXT_PUBLIC_BASE_PATH='' NEXT_PUBLIC_STATIC_EXPORT=true NEXT_PUBLIC_API_MODE=gateway NEXT_PUBLIC_GATEWAY_URL=same-origin and extract to $ROOT_NEXT_DIR first."
      exit 1
    fi
    BACKUP="/etc/nginx/sites-available/masalname.bak.pre-cutover.$(date +%Y%m%d-%H%M%S)"
    cp -a "$NGINX_SITE" "$BACKUP"
    echo "  Backup saved: $BACKUP"
    python3 - "$NGINX_SITE" "$ROOT_NEXT_DIR" "$MARKER_COMMENT" <<'PY'
import sys
path, root_dir, marker = sys.argv[1], sys.argv[2], sys.argv[3]
text = open(path, 'r', encoding='utf-8').read()
if marker in text:
    print("  Already cut over.")
    sys.exit(0)
cutover_block = f"""    {marker}
    location ^~ /_next/ {{
        alias {root_dir}/_next/;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }}

    location ^~ /legacy/ {{
        rewrite ^/legacy/(.*)$ /$1 break;
        proxy_pass http://127.0.0.1:6510;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }}

    location / {{
        root {root_dir};
        try_files $uri $uri/index.html /dashboard/index.html =404;
    }}
"""
needle = "    location / {"
assert needle in text, "Expected location / block"
idx = text.index(needle)
end = text.index("\n    }", idx) + len("\n    }")
updated = text[:idx] + cutover_block + text[end:]
open(path, 'w', encoding='utf-8').write(updated)
PY
    if ! nginx -t; then
      echo "ERROR: nginx -t failed! Restoring $BACKUP"
      cp -a "$BACKUP" "$NGINX_SITE"
      exit 1
    fi
    systemctl reload nginx
    echo "SUCCESS: Cutover active! Legacy still reachable at /legacy/ and internal :6510."
    ;;
  --rollback)
    LATEST_BAK="$(ls -1t /etc/nginx/sites-available/masalname.bak.pre-cutover.* 2>/dev/null | head -n 1 || true)"
    if [[ -z "$LATEST_BAK" ]]; then
      echo "ERROR: No pre-cutover backup found."
      exit 1
    fi
    cp -a "$LATEST_BAK" "$NGINX_SITE"
    nginx -t
    systemctl reload nginx
    echo "SUCCESS: Rolled back Nginx to $LATEST_BAK"
    ;;
  *)
    echo "Usage: $0 [--status | --cutover | --rollback]"
    exit 1
    ;;
esac
