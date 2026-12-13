# Rotating the application database password

Use this runbook to rotate the `knabjam_app` login password for one hosted
Supabase project. This is separate from the `postgres` administrator password:
the dashboard's **Reset database password** changes the latter, not this custom
role. Repeat the procedure independently for each affected project.

## Before you start

- Confirm the target project and identify every application, local environment,
  job, and deployment using its `knabjam_app` login. Rotating the password can
  interrupt new connections until every consumer is updated and restarted or
  redeployed. Existing pooled sessions may remain open; rotation alone does not
  immediately terminate them.
- Choose a strong, unique password and save it in an approved password manager.
  Never paste it into chat, a terminal command, SQL editor, source file, or
  migration. Use the private prompts and secret stores described below.
- Have the target project's administrator database password available. Do not
  use the `knabjam_app` password to administer the role. This procedure needs
  `psql` and a database administrator permitted to alter `knabjam_app`.
- For a deployed service that cannot tolerate interruption, plan a separate
  parallel-role migration first. This runbook changes the existing login and
  is not a zero-downtime rotation.

## 1. Change the password

1. In the correct Supabase project, select **Connect** and choose **Session
   pooler**. Note its host and project reference. Use the session pooler for
   this administrative session, not the transaction-pooler port.
2. In a private terminal, replace the two placeholders below with the host and
   project reference. Neither is a password. Run the command and enter the
   **administrator** database password at the prompt:

   ```sh
   PGSSLMODE=require psql -h YOUR_POOLER_HOST -p 5432 -U postgres.YOUR_PROJECT_REF -d postgres -W
   ```

   This requires TLS but does not verify the server's identity. For verified
   TLS, follow [Supabase's SSL instructions](https://supabase.com/docs/guides/database/connecting-to-postgres#ssl)
   to configure the project's root certificate and `verify-full` instead.
3. At the `psql` prompt, confirm the database user is `postgres`:

   ```sql
   SELECT current_user, current_database();
   ```

   If it is not the expected administrator or project, stop and reconnect.
4. At the same prompt, run this **psql command**, not SQL:

   ```text
   \password knabjam_app
   ```

   Enter the new `knabjam_app` password twice at the hidden prompts. PostgreSQL's
   [`\password` command](https://www.postgresql.org/docs/current/app-psql.html)
   avoids placing the cleartext password in command history or the server log.
   If it reports an error, stop; do not assume the password changed.
5. Leave `psql` with `\q`.

## 2. Update the consumers

1. Update `DATABASE_URL` wherever this project's `knabjam_app` login is used.
   For local development, edit `apps/web/.env.local` privately with
   `vim apps/web/.env.local`; never commit or share the file. Change only the
   password in the existing URL, retaining the host, database, port and user.
   Percent-encode reserved characters in the URL password, using a trusted local
   tool or password manager, not an online encoder.
2. For each affected Vercel environment, update its `DATABASE_URL` in the
   project's environment-variable settings and redeploy the affected deployment.
   Changes apply to new deployments, not existing ones. Preview settings may
   apply to multiple branches; check their scope before editing. Do not change
   Production unless it actually uses this login and the change is approved.
3. Update any other identified consumers and restart them. Keep
   `MIGRATION_DATABASE_URL` separate: it uses an administrative connection and
   is not changed by rotating `knabjam_app`.

The shared transaction-pooler username is `knabjam_app.YOUR_PROJECT_REF` and
the port is `6543`. Obtain the host from the target project's Supabase Connect
dialog; do not guess it. See [Supabase's connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres).

## 3. Verify

1. Test a **new** connection through the transaction pooler. Replace the host
   and project reference, then enter the new `knabjam_app` password at the
   prompt:

   ```sh
   PGSSLMODE=require psql -h YOUR_POOLER_HOST -p 6543 -U knabjam_app.YOUR_PROJECT_REF -d postgres -W
   ```

2. Run `SELECT current_user, current_database();` and confirm `current_user` is
   `knabjam_app`. Exit with `\q`, restart the local app if applicable, and test
   sign-in and the affected deployed flows. Do not display connection URLs or
   secrets while troubleshooting.
3. If pooler authentication fails immediately after rotation, do not rotate
   repeatedly. Follow [Supabase's pooler troubleshooting guidance](https://supabase.com/kb/troubleshooting/supavisor-error-password-authentication-failed-after-password-rotation),
   including a new connection attempt and, where reachable, a direct connection
   to distinguish an incorrect password from a temporary pooler cache delay.
   Investigate persistent errors before declaring success.

Record which consumers were updated and verified, without recording the
password. Retire the old secret from the password manager according to your
incident and retention policy.
