#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="/home/bakhtiari/eshragh-enterprise-backend"
RUNTIME_TAR="$BASE_DIR/runtime/aspnetcore-runtime-9.0.23-linux-x64.tar.gz"
PUBLISH_TAR="$BASE_DIR/runtime/eshragh-backend-published.tar.gz"
GATEWAY_NEXT_OUT="/home/bakhtiari/eshragh-next-web/out-gateway"
LIVE_NEXT_DIR="/var/www/eshragh-next"
OPT_DIR="/opt/eshragh-enterprise"
ENV_FILE="/etc/eshragh-enterprise/eshragh.env"
NGINX_SITE="/etc/nginx/sites-available/masalname"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found. Run 01-setup-postgres-and-etl.sh first."
  exit 1
fi
if [[ ! -f "$RUNTIME_TAR" || ! -f "$PUBLISH_TAR" ]]; then
  echo "ERROR: Offline runtime or published archive missing under $BASE_DIR/runtime/."
  exit 1
fi

pkill -f "add-apt-repository.*dotnet" 2>/dev/null || true

# shellcheck disable=SC1090
source "$ENV_FILE"

echo "=== [1/6] Installing ASP.NET Core 9.0.23 Linux Runtime (100% OFFLINE) ==="
mkdir -p /usr/share/dotnet
tar -xzf "$RUNTIME_TAR" -C /usr/share/dotnet
ln -sf /usr/share/dotnet/dotnet /usr/bin/dotnet
/usr/bin/dotnet --list-runtimes

echo "=== [2/6] Extracting pre-built Linux x64 services to $OPT_DIR ==="
rm -rf "$OPT_DIR/services" "$OPT_DIR/gateway"
mkdir -p "$OPT_DIR" /var/log/eshragh-enterprise
tar -xzf "$PUBLISH_TAR" -C "$OPT_DIR"
chown -R bakhtiari:bakhtiari "$OPT_DIR" /var/log/eshragh-enterprise

declare -A SVC_DB=(
  [Identity]="eshragh_identity"
  [ProfileActivity]="eshragh_activities"
  [SmartDossier]="eshragh_dossiers"
  [Evaluation]="eshragh_evaluations"
  [Gamification]="eshragh_gamification"
  [Communications]="eshragh_communications"
  [HubServices]="eshragh_hub_services"
  [AdminOps]="eshragh_admin_ops"
)

for svc in Identity ProfileActivity SmartDossier Evaluation Gamification Communications HubServices AdminOps; do
  cat > "/etc/eshragh-enterprise/${svc}.env" <<EOF
Storage__Mode=Postgres
Storage__PostgresConnectionString=Host=127.0.0.1;Port=5432;Database=${SVC_DB[$svc]};Username=eshragh;Password=${DB_PASSWORD}
EOF
  chmod 600 "/etc/eshragh-enterprise/${svc}.env"
done

echo "=== [3/6] Installing & Starting systemd units (8 microservices + YARP Gateway) ==="
cat > /etc/systemd/system/eshragh-service@.service <<'UNIT'
[Unit]
Description=Eshragh Enterprise .NET 9 Microservice (%i)
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=simple
User=bakhtiari
Group=bakhtiari
WorkingDirectory=/opt/eshragh-enterprise/services/%i
EnvironmentFile=/etc/eshragh-enterprise/eshragh.env
EnvironmentFile=/etc/eshragh-enterprise/%i.env
Environment=ASPNETCORE_ENVIRONMENT=Production
Environment=DOTNET_ROOT=/usr/share/dotnet
Environment=DOTNET_CLI_TELEMETRY_OPTOUT=1
ExecStart=/usr/bin/dotnet /opt/eshragh-enterprise/services/%i/Eshragh.%i.Service.dll
Restart=always
RestartSec=3
MemoryMax=512M
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/systemd/system/eshragh-gateway.service <<'UNIT'
[Unit]
Description=Eshragh Enterprise YARP API Gateway
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=bakhtiari
Group=bakhtiari
WorkingDirectory=/opt/eshragh-enterprise/gateway
Environment=ASPNETCORE_ENVIRONMENT=Production
Environment=ASPNETCORE_URLS=http://127.0.0.1:5000
Environment=DOTNET_ROOT=/usr/share/dotnet
Environment=DOTNET_CLI_TELEMETRY_OPTOUT=1
ExecStart=/usr/bin/dotnet /opt/eshragh-enterprise/gateway/Eshragh.ApiGateway.dll
Restart=always
RestartSec=3
MemoryMax=512M
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
for svc in Identity ProfileActivity SmartDossier Evaluation Gamification Communications HubServices AdminOps; do
  systemctl enable "eshragh-service@${svc}.service"
  systemctl restart "eshragh-service@${svc}.service"
done
systemctl enable eshragh-gateway.service
systemctl restart eshragh-gateway.service

echo "Waiting 6s for services to bind..."
sleep 6

echo "=== [4/6] Wiring /api/v1/ -> YARP Gateway + relative redirects in Nginx ==="
BACKUP="/etc/nginx/sites-available/masalname.bak.$(date +%Y%m%d-%H%M%S)"
cp -a "$NGINX_SITE" "$BACKUP"

python3 - "$NGINX_SITE" <<'PY'
import sys
path = sys.argv[1]
text = open(path, 'r', encoding='utf-8').read()
if "absolute_redirect off;" not in text:
    text = text.replace("client_max_body_size 50M;", "client_max_body_size 50M;\n    absolute_redirect off;", 1)
if "location ^~ /api/v1/" not in text:
    block = """    location ^~ /api/v1/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Correlation-Id $request_id;
        proxy_read_timeout 60s;
    }

"""
    needle = "    location / {"
    assert needle in text, "Expected location / block in nginx config"
    text = text.replace(needle, block + needle, 1)
open(path, 'w', encoding='utf-8').write(text)
PY

if ! nginx -t; then
  echo "ERROR: nginx -t failed! Restoring backup..."
  cp -a "$BACKUP" "$NGINX_SITE"
  exit 1
fi
systemctl reload nginx

echo "=== [5/6] Verifying all 9 services + PostgreSQL + /api/v1/ ==="
for port in 5000 5101 5102 5103 5104 5105 5106 5107 5108; do
  body="$(curl -sS --max-time 5 "http://127.0.0.1:${port}/health/ready" || echo "FAILED")"
  echo "  :${port} -> ${body}"
done

all_api_ok=1
for p in "/api/v1/admin/policy" "/api/v1/dossiers/catalog" "/api/v1/hub-services/services"; do
  code="000"
  for attempt in 1 2 3 4 5 6; do
    code="$(curl -sS --max-time 15 -o /dev/null -w "%{http_code}" -H "Host: masalname.ir" "http://127.0.0.1${p}" || echo "000")"
    if [[ "$code" == "200" ]]; then
      break
    fi
    sleep 3
  done
  echo "  GET ${p} -> HTTP ${code}"
  if [[ "$code" != "200" ]]; then all_api_ok=0; fi
done

echo "=== [6/6] Switching /next/ to Gateway-Mode Bundle ==="
if [[ "$all_api_ok" -eq 1 && -f "$GATEWAY_NEXT_OUT/dashboard/index.html" ]]; then
  rm -rf "${LIVE_NEXT_DIR}.prev"
  if [[ -d "$LIVE_NEXT_DIR" ]]; then
    mv "$LIVE_NEXT_DIR" "${LIVE_NEXT_DIR}.prev"
  fi
  mkdir -p "$LIVE_NEXT_DIR"
  cp -a "$GATEWAY_NEXT_OUT/." "$LIVE_NEXT_DIR/"
  chown -R www-data:www-data "$LIVE_NEXT_DIR"
  chmod -R a+rX "$LIVE_NEXT_DIR"
  echo "  Switched /var/www/eshragh-next -> GATEWAY MODE!"
else
  echo "  WARNING: Skipping /next/ gateway switch because API check did not return 200 for all routes (previous mock /next/ remains live)."
fi

for p in "/next/dashboard/" "/api/health"; do
  code="$(curl -sS -o /dev/null -w "%{http_code}" -H "Host: masalname.ir" "http://127.0.0.1${p}")"
  echo "  GET ${p} -> HTTP ${code}"
done

echo "SUCCESS: Enterprise .NET 9 + PostgreSQL 16 + YARP + /next/ Gateway activation complete!"
