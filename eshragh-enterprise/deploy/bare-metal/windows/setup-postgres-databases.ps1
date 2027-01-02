param(
  [string]$PgHost = "localhost",
  [int]$PgPort = 5432,
  [string]$SuperUser = "postgres",
  [string]$AppUser = "eshragh"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command psql -ErrorAction SilentlyContinue)) {
  Write-Host "ERROR: PostgreSQL client (psql) is not installed on this machine." -ForegroundColor Red
  Write-Host "Install PostgreSQL 16+ (bare-metal, no Docker) and ensure psql is on PATH." -ForegroundColor Yellow
  exit 1
}

$migrationsDir = Resolve-Path (Join-Path $PSScriptRoot "..\..\..\database\migrations")
Write-Host "Applying PostgreSQL DDL migrations from: $migrationsDir" -ForegroundColor Cyan

# Run bootstrap once (databases must not already exist)
$bootstrap = Join-Path $migrationsDir "00_bootstrap_databases.sql"
Write-Host "-> $bootstrap"
psql -h $PgHost -p $PgPort -U $SuperUser -f $bootstrap

$map = @(
  @{ Db = "eshragh_identity";       File = "01_eshragh_identity.sql" },
  @{ Db = "eshragh_activities";     File = "02_eshragh_activities.sql" },
  @{ Db = "eshragh_dossiers";       File = "03_eshragh_dossiers.sql" },
  @{ Db = "eshragh_evaluations";    File = "04_eshragh_evaluations.sql" },
  @{ Db = "eshragh_gamification";   File = "05_eshragh_gamification.sql" },
  @{ Db = "eshragh_communications"; File = "06_eshragh_communications.sql" },
  @{ Db = "eshragh_hub_services";   File = "07_eshragh_hub_services.sql" },
  @{ Db = "eshragh_admin_ops";      File = "08_eshragh_admin_ops.sql" }
)

foreach ($item in $map) {
  $sqlPath = Join-Path $migrationsDir $item.File
  Write-Host "-> $($item.Db) <= $($item.File)" -ForegroundColor Green
  psql -h $PgHost -p $PgPort -U $AppUser -d $item.Db -v ON_ERROR_STOP=1 -f $sqlPath
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "All 8 PostgreSQL databases migrated successfully." -ForegroundColor Cyan
