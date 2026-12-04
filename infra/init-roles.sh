#!/bin/sh
set -eu
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v ON_ERROR_STOP=1 \
    --set=runtime_password="$RUNTIME_PASSWORD" --set=migration_password="$MIGRATION_PASSWORD" <<'SQL'
CREATE ROLE operix_runtime LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'runtime_password';
CREATE ROLE operix_bootstrap NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE operix_migrate LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'migration_password';
GRANT operix_bootstrap TO operix_migrate;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO operix_migrate;
CREATE SCHEMA operix AUTHORIZATION operix_migrate;
CREATE EXTENSION vector;
SQL
