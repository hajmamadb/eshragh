-- Eshragh Enterprise — Database-per-Service Bootstrap (PostgreSQL 16+ Bare-Metal)
-- Run as PostgreSQL superuser: psql -U postgres -f 00_bootstrap_databases.sql
-- Least-privilege note: Create role `eshragh` with a strong password via environment/interactive prompt before running:
--   CREATE ROLE eshragh WITH LOGIN PASSWORD '<STRONG_PASSWORD>';

CREATE DATABASE eshragh_identity        OWNER eshragh;
CREATE DATABASE eshragh_activities      OWNER eshragh;
CREATE DATABASE eshragh_dossiers        OWNER eshragh;
CREATE DATABASE eshragh_evaluations     OWNER eshragh;
CREATE DATABASE eshragh_gamification    OWNER eshragh;
CREATE DATABASE eshragh_communications  OWNER eshragh;
CREATE DATABASE eshragh_hub_services    OWNER eshragh;
CREATE DATABASE eshragh_admin_ops       OWNER eshragh;
