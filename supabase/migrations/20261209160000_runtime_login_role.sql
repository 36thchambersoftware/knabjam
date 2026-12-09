DO $$
DECLARE
  app_role pg_roles%ROWTYPE;
BEGIN
  SELECT * INTO app_role FROM pg_roles WHERE rolname = 'knabjam_app';
  IF NOT FOUND THEN
    CREATE ROLE knabjam_app
      LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  ELSIF NOT app_role.rolcanlogin OR app_role.rolsuper OR app_role.rolcreatedb
    OR app_role.rolcreaterole OR app_role.rolreplication
    OR app_role.rolbypassrls OR NOT app_role.rolinherit THEN
    RAISE EXCEPTION 'Existing knabjam_app role has unsafe attributes.';
  END IF;
END
$$;
--> statement-breakpoint
GRANT knabjam_runtime TO knabjam_app WITH INHERIT TRUE, SET FALSE;
