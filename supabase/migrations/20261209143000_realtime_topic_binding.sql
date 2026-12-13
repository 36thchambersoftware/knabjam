DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS knabjam_private_user_channel_read ON realtime.messages';
    EXECUTE 'DROP POLICY IF EXISTS knabjam_private_user_channel_write ON realtime.messages';
    EXECUTE 'CREATE POLICY knabjam_private_user_channel_read
      ON realtime.messages FOR SELECT TO authenticated
      USING (
        topic = (SELECT realtime.topic())
        AND (SELECT realtime.topic()) = ''user:'' || (SELECT auth.uid()::text)
        AND extension IN (''broadcast'', ''presence'')
      )';
    EXECUTE 'CREATE POLICY knabjam_private_user_channel_write
      ON realtime.messages FOR INSERT TO authenticated
      WITH CHECK (
        topic = (SELECT realtime.topic())
        AND (SELECT realtime.topic()) = ''user:'' || (SELECT auth.uid()::text)
        AND extension IN (''broadcast'', ''presence'')
      )';
  END IF;
END
$$;
