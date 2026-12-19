DO $$
DECLARE
  grantee text;
  target regclass;
  columns text;
  targets regclass[] := ARRAY[
    'public."user"'::regclass, 'public.session'::regclass,
    'public.account'::regclass, 'public.verification'::regclass,
    'public."rateLimit"'::regclass, 'public.profiles'::regclass,
    'public.role_assignments'::regclass, 'public.idempotency_records'::regclass,
    'public.outbox_events'::regclass, 'public.outbox_deliveries'::regclass,
    'public.feature_flags'::regclass, 'public.audit_log'::regclass,
    'public.config_versions'::regclass
  ];
BEGIN
  FOREACH grantee IN ARRAY ARRAY['PUBLIC', 'anon', 'authenticated'] LOOP
    IF grantee <> 'PUBLIC' AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = grantee) THEN
      CONTINUE;
    END IF;

    FOREACH target IN ARRAY targets LOOP
      EXECUTE format(
        'REVOKE ALL PRIVILEGES ON TABLE %s FROM %s',
        target, CASE WHEN grantee = 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(grantee) END
      );
      SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum)
      INTO columns
      FROM pg_attribute
      WHERE attrelid = target AND attnum > 0 AND NOT attisdropped;
      IF columns IS NOT NULL THEN
        EXECUTE format(
          'REVOKE SELECT (%1$s), INSERT (%1$s), UPDATE (%1$s), REFERENCES (%1$s) ON TABLE %2$s FROM %3$s',
          columns, target, CASE WHEN grantee = 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(grantee) END
        );
      END IF;
      IF grantee <> 'PUBLIC' AND (
        has_any_column_privilege(grantee, target, 'SELECT')
        OR has_any_column_privilege(grantee, target, 'INSERT')
        OR has_any_column_privilege(grantee, target, 'UPDATE')
        OR has_any_column_privilege(grantee, target, 'REFERENCES')
        OR has_table_privilege(grantee, target, 'DELETE')
        OR has_table_privilege(grantee, target, 'TRUNCATE')
        OR has_table_privilege(grantee, target, 'TRIGGER')
        OR CASE WHEN current_setting('server_version_num')::integer >= 170000
          THEN has_table_privilege(grantee, target, 'MAINTAIN') ELSE false END
      ) THEN
        RAISE EXCEPTION 'API role % still has privileges on % after revocation', grantee, target;
      END IF;
    END LOOP;

    IF grantee <> 'PUBLIC' THEN
      EXECUTE format(
        'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL PRIVILEGES ON TABLES FROM %I',
        grantee
      );
    END IF;
  END LOOP;
END
$$;
