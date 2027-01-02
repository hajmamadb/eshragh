#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="/home/bakhtiari/eshragh-enterprise-backend"
LEGACY_DATA_DIR="/home/bakhtiari/eshragh-masalname/data"
MIGRATIONS_DIR="$BASE_DIR/database/migrations"
ETL_SCRIPT="$BASE_DIR/tools/etl-sqlite-to-postgres/etl-runner.mjs"
ETL_OUT="$BASE_DIR/etl-out"
ENV_DIR="/etc/eshragh-enterprise"
ENV_FILE="$ENV_DIR/eshragh.env"
NODE_BIN="/home/bakhtiari/.nvm/versions/node/v22.23.5/bin/node"

echo "=== [1/5] Preparing /etc/eshragh-enterprise/eshragh.env ==="
mkdir -p "$ENV_DIR"
chmod 700 "$ENV_DIR"
if [[ -f "$ENV_FILE" ]] && grep -q '^DB_PASSWORD=' "$ENV_FILE"; then
  echo "Reusing existing DB_PASSWORD from $ENV_FILE"
  # shellcheck disable=SC1090
  source "$ENV_FILE"
else
  DB_PASSWORD="$(openssl rand -hex 18)"
  cat > "$ENV_FILE" <<EOF
DB_PASSWORD=${DB_PASSWORD}
Storage__Mode=Postgres
Storage__RedisConnectionString=127.0.0.1:6379
Storage__RabbitMqHost=127.0.0.1
Storage__RabbitMqVirtualHost=/
Otel__Endpoint=
EOF
  chmod 600 "$ENV_FILE"
  echo "Generated new DB_PASSWORD in $ENV_FILE (chmod 600)"
fi

echo "=== [2/5] Creating PostgreSQL role 'eshragh' and 8 isolated databases ==="
su - postgres -c "psql -v ON_ERROR_STOP=1" <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eshragh') THEN
    CREATE ROLE eshragh WITH LOGIN PASSWORD '${DB_PASSWORD}';
  ELSE
    ALTER ROLE eshragh WITH PASSWORD '${DB_PASSWORD}';
  END IF;
END
\$\$;
SQL

DBS=(
  eshragh_identity
  eshragh_activities
  eshragh_dossiers
  eshragh_evaluations
  eshragh_gamification
  eshragh_communications
  eshragh_hub_services
  eshragh_admin_ops
)

for db in "${DBS[@]}"; do
  exists="$(su - postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='${db}'\"")"
  if [[ "$exists" != "1" ]]; then
    echo "  Creating database: $db"
    su - postgres -c "createdb -O eshragh '$db'"
  else
    echo "  Database already exists: $db"
  fi
done

echo "=== [3/5] Applying idempotent PostgreSQL DDL migrations (01..08) ==="
PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d eshragh_identity       -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/01_eshragh_identity.sql"
PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d eshragh_activities     -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/02_eshragh_activities.sql"
PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d eshragh_dossiers       -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/03_eshragh_dossiers.sql"
PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d eshragh_evaluations    -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/04_eshragh_evaluations.sql"
PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d eshragh_gamification   -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/05_eshragh_gamification.sql"
PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d eshragh_communications -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/06_eshragh_communications.sql"
PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d eshragh_hub_services   -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/07_eshragh_hub_services.sql"
PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d eshragh_admin_ops      -v ON_ERROR_STOP=1 -f "$MIGRATIONS_DIR/08_eshragh_admin_ops.sql"

echo "=== [4/5] Running READ-ONLY ETL export from legacy SQLite -> $ETL_OUT ==="
rm -rf "$ETL_OUT"
mkdir -p "$ETL_OUT"
NODE_SQLITE_FLAG=""
if ! "$NODE_BIN" -e 'import("node:sqlite").then(()=>process.exit(0)).catch(()=>process.exit(1))' 2>/dev/null; then
  NODE_SQLITE_FLAG="--experimental-sqlite"
fi
"$NODE_BIN" $NODE_SQLITE_FLAG "$ETL_SCRIPT" --write --data-dir "$LEGACY_DATA_DIR" --out-dir "$ETL_OUT" > "$ETL_OUT/stdout-manifest.json"
chown -R bakhtiari:bakhtiari "$ETL_OUT"

echo "=== [5/5] Importing idempotent SQL files into PostgreSQL 16 databases ==="
for sqlfile in "$ETL_OUT"/*.sql; do
  [[ -f "$sqlfile" ]] || continue
  fname="$(basename "$sqlfile")"
  target_db="${fname%%__*}"
  echo "  Importing $fname -> $target_db"
  PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d "$target_db" -v ON_ERROR_STOP=1 -f "$sqlfile" > /dev/null
done

echo "=== ROW COUNT VERIFICATION ==="
for spec in \
  "eshragh_identity:users" \
  "eshragh_identity:bale_chat_links" \
  "eshragh_activities:activity_cards" \
  "eshragh_dossiers:smart_skill_catalog" \
  "eshragh_dossiers:dossier_cases" \
  "eshragh_gamification:point_ledger" \
  "eshragh_communications:announcements" \
  "eshragh_communications:support_tickets" \
  "eshragh_hub_services:hub_services" \
  "eshragh_admin_ops:audit_logs"; do
  db="${spec%%:*}"
  tbl="${spec##*:}"
  cnt="$(PGPASSWORD="$DB_PASSWORD" psql -h 127.0.0.1 -U eshragh -d "$db" -tAc "SELECT count(*) FROM ${tbl}")"
  echo "  ${db}.${tbl} = ${cnt}"
done

echo "SUCCESS: All 8 PostgreSQL 16 databases initialized and legacy data imported safely (read-only)."
