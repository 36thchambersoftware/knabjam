DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_auth_members m
    JOIN pg_roles granted ON granted.oid = m.roleid
    JOIN pg_roles member ON member.oid = m.member
    WHERE granted.rolname = 'knabjam_runtime'
      AND member.rolname IN ('anon', 'authenticated', 'authenticator', 'service_role')
  ) THEN
    RAISE EXCEPTION 'A Supabase API role must not inherit knabjam_runtime.';
  END IF;
END
$$;
