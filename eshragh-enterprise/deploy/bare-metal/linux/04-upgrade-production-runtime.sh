#!/usr/bin/env bash
set -euo pipefail

MODE="${1:---full}"
BASE_DIR="/home/bakhtiari/eshragh-enterprise-backend"
PUBLISH_TAR="$BASE_DIR/runtime/eshragh-backend-published.tar.gz"
OPT_DIR="/opt/eshragh-enterprise"
ENV_DIR="/etc/eshragh-enterprise"
LEGACY_ENV="/home/bakhtiari/eshragh-masalname/.env"
LEGACY_DB="/home/bakhtiari/eshragh-masalname/data/eshragh-core.sqlite"
INTEGRATIONS_ENV="$ENV_DIR/integrations.env"

if [[ "$MODE" != "--sync-integrations-only" && ! -f "$PUBLISH_TAR" ]]; then
  echo "ERROR: $PUBLISH_TAR not found."
  exit 1
fi
if [[ ! -f "$ENV_DIR/eshragh.env" ]]; then
  echo "ERROR: $ENV_DIR/eshragh.env not found."
  exit 1
fi

echo "=== [1/5] Generating/keeping OutboxRelay__InternalEventKey (secret not printed) ==="
if ! grep -q '^OutboxRelay__InternalEventKey=' "$ENV_DIR/eshragh.env"; then
  RELAY_KEY="$(openssl rand -hex 32)"
  printf '\nOutboxRelay__InternalEventKey=%s\n' "$RELAY_KEY" >> "$ENV_DIR/eshragh.env"
  chmod 600 "$ENV_DIR/eshragh.env"
  echo "  Added new OutboxRelay__InternalEventKey to eshragh.env"
else
  echo "  Existing OutboxRelay__InternalEventKey kept"
fi

echo "=== [2/5] Reading legacy integration settings (READ-ONLY) into $INTEGRATIONS_ENV ==="
python3 - "$LEGACY_ENV" "$LEGACY_DB" "$INTEGRATIONS_ENV" <<'PY'
import os, subprocess, json, sys

legacy_env_path, legacy_db_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]

env_map = {}
if os.path.isfile(legacy_env_path):
    with open(legacy_env_path, 'r', encoding='utf-8', errors='ignore') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            k, v = line.split('=', 1)
            v = v.strip().strip('"').strip("'")
            env_map[k.strip()] = v

tsms = {}
bale = {}
ai_db = {}
if os.path.isfile(legacy_db_path):
    node_script = r"""
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.argv[1], { readOnly: true });
function readTable(name) {
  try {
    const rows = db.prepare(`SELECT setting_key, setting_value FROM ${name}`).all();
    const out = {};
    for (const r of rows) out[r.setting_key] = r.setting_value || '';
    return out;
  } catch { return {}; }
}
let aiModel = {};
try {
  const row = db.prepare("SELECT model_id, base_url, api_key, enabled, is_default, priority FROM ai_models WHERE api_key IS NOT NULL AND TRIM(api_key) != '' ORDER BY is_default DESC, enabled DESC, priority ASC LIMIT 1").get();
  if (row) aiModel = row;
} catch {}
console.log(JSON.stringify({ tsms: readTable('tsms_settings'), bale: readTable('bale_settings'), aiModel }));
db.close();
"""
    for node_bin in [
        '/home/bakhtiari/.nvm/versions/node/v22.23.5/bin/node',
        'node',
    ]:
        try:
            res = subprocess.run([node_bin, '-e', node_script, legacy_db_path], capture_output=True, text=True, timeout=15)
            if res.returncode == 0 and res.stdout.strip():
                data = json.loads(res.stdout.strip())
                tsms = data.get('tsms', {})
                bale = data.get('bale', {})
                ai_db = data.get('aiModel', {}) or {}
                break
        except Exception:
            continue

ai_base = ai_db.get('base_url') or env_map.get('ISMC_AI_BASE_URL') or env_map.get('GAPGPT_BASE_URL') or ''
ai_key = ai_db.get('api_key') or env_map.get('ISMC_AI_API_KEY') or env_map.get('GAPGPT_API_KEY') or ''
ai_model = ai_db.get('model_id') or env_map.get('ISMC_AI_MODEL') or env_map.get('GAPGPT_DEFAULT_MODEL') or 'qwen38'

enable_sms = 'true' if (tsms.get('username') and tsms.get('password') and tsms.get('sender')) else 'false'
enable_bale = 'true' if bale.get('botToken') else 'false'
enable_ai = 'true' if (ai_base and ai_key) else 'false'

def clean(val):
    return str(val or '').replace('\r', '').replace('\n', '\\n')

lines = [
    f"Integrations__TsmsUsername={clean(tsms.get('username'))}",
    f"Integrations__TsmsPassword={clean(tsms.get('password'))}",
    f"Integrations__TsmsSender={clean(tsms.get('sender'))}",
    "Integrations__WebOtpDomain=masalname.ir",
    f"Integrations__EnableOutboundSms={enable_sms}",
    f"Integrations__BaleBotToken={clean(bale.get('botToken'))}",
    f"Integrations__BaleBotUsername={clean(bale.get('botUsername'))}",
    f"Integrations__BaleWebhookSecret={clean(bale.get('webhookSecret'))}",
    f"Integrations__OtpMessageTemplate={clean(bale.get('otpMessageTemplate') or 'کد ورود شما به اشراق:{otp}\\nwww.masalname.ir')}",
    f"Integrations__EnableOutboundBale={enable_bale}",
    f"Integrations__AiBaseUrl={clean(ai_base)}",
    f"Integrations__AiApiKey={clean(ai_key)}",
    f"Integrations__AiModel={clean(ai_model)}",
    f"Integrations__EnableAi={enable_ai}",
]

with open(out_path, 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines) + '\n')
os.chmod(out_path, 0o600)

print(f"  SMS configured={enable_sms}, Bale configured={enable_bale}, AI configured={enable_ai} (model={ai_model})")
print("  Note: Bale setWebhook is NOT changed; legacy bot stays 100% active.")
PY

if [[ "$MODE" == "--sync-integrations-only" ]]; then
  echo "=== [3/3] Updating OutboxRelay__PollIntervalSeconds=20 and restarting integration services ==="
  UNIT_FILE="/etc/systemd/system/eshragh-service@.service"
  if [[ -f "$UNIT_FILE" ]]; then
    sed -i 's|^Environment=OutboxRelay__PollIntervalSeconds=.*|Environment=OutboxRelay__PollIntervalSeconds=20|' "$UNIT_FILE"
  fi
  systemctl daemon-reload
  for svc in Identity SmartDossier Communications ProfileActivity; do
    systemctl restart "eshragh-service@${svc}.service"
    sleep 2
  done
  sleep 4
  echo "  GET /api/v1/identity/integrations/status -> $(curl -sS --max-time 15 -H 'Host: masalname.ir' http://127.0.0.1/api/v1/identity/integrations/status || echo FAILED)"
  echo "  GET /api/v1/dossiers/ai/status -> $(curl -sS --max-time 15 -H 'Host: masalname.ir' http://127.0.0.1/api/v1/dossiers/ai/status || echo FAILED)"
  free -m
  echo "SUCCESS: Integrations synced and Outbox poll interval raised to 20s!"
  exit 0
fi

echo "=== [3/5] Applying SQL migration 09 + Npgsql pool tuning + extracting updated .NET 9 binaries ==="
# shellcheck disable=SC1090
source "$ENV_DIR/eshragh.env"
MIGRATION_09="$BASE_DIR/database/migrations/09_outbox_status_and_dead_letter.sql"
if [[ -f "$MIGRATION_09" ]]; then
  for db in eshragh_identity eshragh_activities eshragh_dossiers eshragh_evaluations eshragh_gamification eshragh_communications eshragh_hub_services eshragh_admin_ops; do
    PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d "$db" -v ON_ERROR_STOP=1 -f "$MIGRATION_09" > /dev/null
    echo "  Migration 09 applied -> $db"
  done
else
  echo "  WARNING: $MIGRATION_09 not found; skipping migration 09."
fi

MIGRATIONS_DIR="$BASE_DIR/database/migrations"
apply_parity_sql() {
  local sql_file="$1"
  local target_db="$2"
  local full_path="$MIGRATIONS_DIR/$sql_file"
  if [[ -f "$full_path" ]]; then
    PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d "$target_db" -v ON_ERROR_STOP=1 -f "$full_path" > /dev/null
    echo "  Parity migration $sql_file applied -> $target_db"
  else
    echo "  WARNING: $full_path not found; skipping."
  fi
}

apply_parity_sql "10a_identity_parity.sql" "eshragh_identity"
apply_parity_sql "10b_activities_parity.sql" "eshragh_activities"
apply_parity_sql "10c_dossiers_parity.sql" "eshragh_dossiers"
apply_parity_sql "11_seed_301_catalog.sql" "eshragh_dossiers"
apply_parity_sql "10d_evaluations_parity.sql" "eshragh_evaluations"
apply_parity_sql "10e_gamification_parity.sql" "eshragh_gamification"
apply_parity_sql "10f_communications_parity.sql" "eshragh_communications"
apply_parity_sql "10g_admin_ops_parity.sql" "eshragh_admin_ops"

mkdir -p /var/lib/eshragh-enterprise/role-documents
chown -R bakhtiari:bakhtiari /var/lib/eshragh-enterprise
chmod 700 /var/lib/eshragh-enterprise/role-documents

for svc in Identity ProfileActivity SmartDossier Evaluation Gamification Communications HubServices AdminOps; do
  envf="$ENV_DIR/${svc}.env"
  if [[ -f "$envf" ]] && ! grep -q 'Maximum Pool Size=' "$envf"; then
    sed -i 's|^\(Storage__PostgresConnectionString=.*\)$|\1;Maximum Pool Size=8;Minimum Pool Size=0;Connection Idle Lifetime=60|' "$envf"
  fi
  chmod 600 "$envf"
done

rm -rf "$OPT_DIR/services" "$OPT_DIR/gateway"
mkdir -p "$OPT_DIR"
tar -xzf "$PUBLISH_TAR" -C "$OPT_DIR"
chown -R bakhtiari:bakhtiari "$OPT_DIR"

GATEWAY_NEXT_OUT="/home/bakhtiari/eshragh-next-web/out-gateway"
LIVE_NEXT_DIR="/var/www/eshragh-next"
if [[ -f "$GATEWAY_NEXT_OUT/admin/index.html" && -f "$GATEWAY_NEXT_OUT/dashboard/index.html" ]]; then
  rm -rf "${LIVE_NEXT_DIR}.prev"
  if [[ -d "$LIVE_NEXT_DIR" ]]; then
    mv "$LIVE_NEXT_DIR" "${LIVE_NEXT_DIR}.prev"
  fi
  mkdir -p "$LIVE_NEXT_DIR"
  cp -a "$GATEWAY_NEXT_OUT/." "$LIVE_NEXT_DIR/"
  chown -R www-data:www-data "$LIVE_NEXT_DIR"
  chmod -R a+rX "$LIVE_NEXT_DIR"
  echo "  Switched /var/www/eshragh-next -> hardened gateway bundle (backup at ${LIVE_NEXT_DIR}.prev)"
fi

echo "=== [4/5] Applying low-RAM GC & MemoryMax systemd tuning and restarting staggered ==="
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
EnvironmentFile=-/etc/eshragh-enterprise/integrations.env
Environment=ASPNETCORE_ENVIRONMENT=Production
Environment=DOTNET_ROOT=/usr/share/dotnet
Environment=DOTNET_CLI_TELEMETRY_OPTOUT=1
Environment=DOTNET_gcServer=0
Environment=DOTNET_GCConserveMemory=9
Environment=DOTNET_GCHeapHardLimit=0x6000000
Environment=OutboxRelay__Enabled=true
Environment=OutboxRelay__PollIntervalSeconds=20
Environment=Auth__IdentityBaseUrl=http://127.0.0.1:5101
Environment=Auth__AllowSignedTestHeader=false
Environment=Storage__RoleDocumentsRoot=/var/lib/eshragh-enterprise/role-documents
ExecStart=/usr/bin/dotnet /opt/eshragh-enterprise/services/%i/Eshragh.%i.Service.dll
Restart=always
RestartSec=3
MemoryMax=192M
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
EnvironmentFile=/etc/eshragh-enterprise/eshragh.env
Environment=ASPNETCORE_ENVIRONMENT=Production
Environment=ASPNETCORE_URLS=http://127.0.0.1:5000
Environment=Auth__IdentityBaseUrl=http://127.0.0.1:5101
Environment=Auth__AllowSignedTestHeader=false
Environment=DOTNET_ROOT=/usr/share/dotnet
Environment=DOTNET_CLI_TELEMETRY_OPTOUT=1
Environment=DOTNET_gcServer=0
Environment=DOTNET_GCConserveMemory=9
Environment=DOTNET_GCHeapHardLimit=0x6000000
ExecStart=/usr/bin/dotnet /opt/eshragh-enterprise/gateway/Eshragh.ApiGateway.dll
Restart=always
RestartSec=3
MemoryMax=192M
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
for svc in Identity ProfileActivity SmartDossier Evaluation Gamification Communications HubServices AdminOps; do
  systemctl restart "eshragh-service@${svc}.service"
  sleep 2
done
systemctl restart eshragh-gateway.service
sleep 4

echo "=== [5/5] Verifying runtime health, Outbox diagnostics, integration status & RAM ==="
for port in 5000 5101 5102 5103 5104 5105 5106 5107 5108; do
  body="$(curl -sS --max-time 10 "http://127.0.0.1:${port}/health/ready" || echo FAILED)"
  echo "  :${port}/health/ready -> ${body}"
done

for port in 5101 5102 5103 5104 5105 5106 5107 5108; do
  ob="$(curl -sS --max-time 8 "http://127.0.0.1:${port}/health/outbox" || echo FAILED)"
  echo "  :${port}/health/outbox -> ${ob}"
done

echo "  --- Public routes (expect HTTP 200) ---"
for ep in /api/v1/dossiers/catalog /api/v1/catalog /api/v1/groups /api/v1/hub-services/services /api/v1/communications/announcements /next/admin/ /next/dashboard/ /next/security-setup/ /next/profile-completion/ /next/role-qa/ /next/group/ /api/health; do
  echo "  GET ${ep} -> HTTP $(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' -H 'Host: masalname.ir' "http://127.0.0.1${ep}")"
done

echo "  --- Protected routes (anonymous MUST return HTTP 401 AUTH_REQUIRED) ---"
for ep in /api/v1/admin/policy /api/v1/identity/users /api/v1/dossiers/queue /api/v1/direct/threads /api/v1/ai-models /api/v1/integrations/status; do
  echo "  GET ${ep} -> HTTP $(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' -H 'Host: masalname.ir' "http://127.0.0.1${ep}")"
done
echo "=== MEMORY ==="
free -m

echo "SUCCESS: Hardened production upgrade complete (Migration 09 + Auth/RBAC + Outbox Dead-Letter + Integrations + Low-RAM tuning)!"
