-- For a new Supabase project, before the application Alembic migrations.
-- Login passwords are assigned privately by the database administrator.
CREATE ROLE operix_runtime LOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE operix_bootstrap NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE operix_migrate LOGIN NOSUPERUSER NOBYPASSRLS;
GRANT operix_bootstrap TO operix_migrate;
GRANT operix_migrate TO CURRENT_USER;
CREATE SCHEMA operix AUTHORIZATION operix_migrate;
REVOKE ALL ON SCHEMA operix FROM PUBLIC, anon, authenticated;
