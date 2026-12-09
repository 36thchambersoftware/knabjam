DO $$
DECLARE
  runtime_role pg_roles%ROWTYPE;
BEGIN
  SELECT * INTO runtime_role FROM pg_roles WHERE rolname = 'knabjam_runtime';
  IF NOT FOUND THEN
    CREATE ROLE knabjam_runtime
      NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
  ELSIF runtime_role.rolcanlogin OR runtime_role.rolsuper OR runtime_role.rolcreatedb
    OR runtime_role.rolcreaterole OR runtime_role.rolreplication
    OR runtime_role.rolbypassrls OR runtime_role.rolinherit THEN
    RAISE EXCEPTION 'Existing knabjam_runtime role has unsafe attributes.';
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO knabjam_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public."user", public.session, public.account, public.verification, public."rateLimit"
  TO knabjam_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON
  public.idempotency_records, public.outbox_deliveries, public.feature_flags
  TO knabjam_runtime;
--> statement-breakpoint
GRANT SELECT, INSERT ON
  public.outbox_events, public.audit_log, public.config_versions
  TO knabjam_runtime;
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public."user"
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.session
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.account
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.verification
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public."rateLimit"
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.idempotency_records
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.outbox_deliveries
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.feature_flags
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.outbox_events
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.audit_log
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY knabjam_runtime_access ON public.config_versions
  FOR ALL TO knabjam_runtime USING (true) WITH CHECK (true);
--> statement-breakpoint
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'CREATE POLICY knabjam_private_user_channel_read
      ON realtime.messages FOR SELECT TO authenticated
      USING (
        (SELECT realtime.topic()) = ''user:'' || (SELECT auth.uid()::text)
        AND extension IN (''broadcast'', ''presence'')
      )';
    EXECUTE 'CREATE POLICY knabjam_private_user_channel_write
      ON realtime.messages FOR INSERT TO authenticated
      WITH CHECK (
        (SELECT realtime.topic()) = ''user:'' || (SELECT auth.uid()::text)
        AND extension IN (''broadcast'', ''presence'')
      )';
  END IF;
END
$$;