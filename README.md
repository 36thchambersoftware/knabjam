# Nabjam

Nabjam is a mobile-first collectible art card platform. Phase 0 establishes the monorepo, local Supabase/Postgres workflow, authentication foundations, public API conventions, and accessible design system.

Some internal identifiers retain the former `knabjam` name for compatibility,
including package names, database roles, and the API problem type URI.

## Requirements

- Node.js 22.14 or newer
- pnpm 12.26.0
- Docker-compatible runtime for local Supabase

Install pnpm with `npm install --global pnpm@12.26.0` on Ubuntu Server or macOS. Install Docker Engine on Ubuntu Server or Docker Desktop/another Docker-compatible runtime on macOS.

## Local setup

1. Install dependencies with `pnpm install`.
2. Copy `.env.example` to `apps/web/.env.local`, then open it with `vim apps/web/.env.local`. Set `BETTER_AUTH_SECRET` to the output of `openssl rand -base64 32`, plus provider credentials for the integrations you use. Never commit `.env.local`.
3. Start the local database with `pnpm supabase start`.
4. Apply pending migrations without deleting local data with `pnpm supabase migration up`.
5. Start the web app with `pnpm dev`.

The local Supabase services expose Studio and Mailpit; use the CLI output for their URLs. Better Auth is the application's identity provider; Supabase Auth is not used by the web app. Auth emails are sent by Resend, not Mailpit. Restart the web app after changing environment values.

`DATABASE_URL` is the web application's runtime connection. The local example
uses the local Supabase Postgres administrator for development only. Hosted
deployments must use a restricted server-only login. Schema migrations use
`MIGRATION_DATABASE_URL`, a separate privileged connection that must never be
added to Vercel runtime environments. When it is unset, Drizzle uses the local
Supabase default; set it explicitly when running migrations against another
database.

The security migrations create the `knabjam_app` login without assigning or
changing a password. Set and verify a unique password for each hosted project
through the provider's secure workflow and store it only in the relevant
secret manager. Do not switch a deployed `DATABASE_URL` to this login until its
transaction-pooler access and the app's authentication and outbox flows have
been verified. For password changes, follow the
[database password rotation runbook](docs/database-password-rotation.md).

## Required provider setup

- **Supabase:** local setup works without an account; create a hosted project for previews and use its transaction-pooler `DATABASE_URL`.
- **Resend:** create an account, verify a sender domain for real email, and set `RESEND_API_KEY` and `EMAIL_FROM`. The `onboarding@resend.dev` test sender can only deliver to the Resend account owner's address.
- **Twilio:** create an account and Verify service, then set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID`.
- **Upstash:** create a Redis database and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
- **QStash:** copy the current and next signing keys into `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY`. Set `QSTASH_OUTBOX_URL` to the exact public HTTPS URL ending in `/api/internal/outbox`. `QSTASH_TOKEN` is needed for API-managed schedules, not for verifying deliveries.
- **Vercel:** connect the GitHub repository to a Pro team/project and add the environment values in project settings to enable previews.

Never put provider credentials in GitHub workflow files. Add them only in local ignored env files or provider secret stores.
For Preview, `auth.nabjam.app` is verified in Resend and the sender uses that
subdomain. Set `EMAIL_FROM` to `Nabjam <no-reply@auth.nabjam.app>` when updating
the Preview sender display name. See [Resend's Namecheap DNS guide](https://resend.com/docs/guides/dns/namecheap)
and [DMARC guidance](https://resend.com/docs/dashboard/domains/dmarc) when
managing email DNS. Sending does not create an inbox.
Set the required auth, database, and Redis variables for each Vercel environment used. For preview auth, enable Vercel system environment variables; Better Auth uses the deployment-specific `VERCEL_URL` and also trusts the current `VERCEL_BRANCH_URL` when present. `APP_URL` must still be a valid URL in Preview, but need not change for every branch. In Production, set `APP_URL` to the exact production origin. An incorrect origin causes sign-in requests to fail with `INVALID_ORIGIN`. Environment-variable changes require a redeploy.

For a custom Preview domain, set `PREVIEW_AUTH_ORIGIN` to its exact HTTPS origin
(for example `https://preview.nabjam.app`), without a path. Better Auth accepts
that origin in Preview only, alongside the deployment and branch URLs. Scope the
variable to the intended Preview branch if other Preview deployments should not
trust that origin. `preview.nabjam.app` is public and tracks the `preview` branch.
It currently shares the hosted test database with the existing test site;
QStash signing-key isolation is unverified. Isolate these before relying on
environment separation.

After deploying a stable, reachable preview URL, create a QStash schedule that sends a POST to `QSTASH_OUTBOX_URL`; for example, `*/2 * * * *` runs every two minutes. Configure a separate database, signing keys, and schedule per environment. Protecting the preview with Vercel deployment authentication may prevent QStash from reaching it; configure an appropriate secure bypass before testing.

The worker verifies QStash's signature and destination URL. Its handlers must perform database-only effects using the supplied transaction; unknown event types remain pending and cause a 503. No domain handlers are registered yet. Retries and schedules count toward QStash usage; two-minute scheduling alone uses approximately 720 messages per day.

### Realtime signing

The authenticated `GET /api/v1/realtime/token` endpoint returns a non-cacheable
JWT whose UUID subject is stable and separate from the Better Auth user ID.
Tokens expire after at most five minutes or when the session was due to expire,
whichever comes first. Signing out does not immediately revoke an already issued
token.

Preview's private Realtime setup has been tested, but no user-facing Realtime
features are enabled. For each additional environment, follow
[Supabase's signing key instructions](https://supabase.com/docs/guides/auth/signing-keys#how-to-create-mint-jwts-if-access-to-the-private-key-or-shared-secret-is-not-possible)
to generate and import a separate ES256 signing key for each environment. Set
`SUPABASE_REALTIME_SIGNING_JWK` to the complete private JWK as a single-line
server-only environment secret, with its `kid` matching the imported key. This
is a **server signing key**, never a user's wallet key or seed phrase. Do not
commit, share, or put it in a public environment variable. Plan key rotation
and revocation before use.

These tokens assume the Postgres `authenticated` role and can reach other
Supabase APIs, not just Realtime. The migration restricts them to private
`user:<uuid>` topics for broadcast and presence, and binds each message row to
the authenticated channel context. Verify grants and deny-by-default RLS on
all exposed schemas. Disable public Realtime access, import the signing key,
and verify allowed and denied access on the deployed project before enabling
any Realtime feature. The current CSP permits browser connections only to the
app itself; allow the necessary Supabase origins and test CSP when adding a
browser Realtime client.

## Checks

Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.

The Postgres integration tests use a separate local database and never reset your application database:

```sh
docker exec supabase_db_knabjam createdb -U postgres knabjam_phase0_test
MIGRATION_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/knabjam_phase0_test pnpm db:migrate
KNABJAM_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/knabjam_phase0_test pnpm --filter @knabjam/db test
```

Create the test database only once. Without `KNABJAM_TEST_DATABASE_URL`, the integration tests are skipped; CI runs them against an isolated Postgres service.

## Deployment

Import the GitHub repository into a Vercel team with Pro enabled. Select `apps/web` as the root directory, choose the Next.js framework preset, and leave the build and output directory overrides disabled. Permit workspace files outside the root directory if Vercel offers that option. Set environment variables from `.env.example` for the appropriate deployment environment and connect a separate hosted Supabase project. Vercel can create Preview deployments from pull requests.

To apply migrations to a separate hosted test project, verify the project reference and inspect the dry run before making changes:

```sh
pnpm supabase login
pnpm supabase link YOUR_PREVIEW_PROJECT_REF
pnpm supabase db push --remote --skip-vault --dry-run
pnpm supabase db push --remote --skip-vault
pnpm supabase migration list --remote
```

The last two commands target the linked hosted project; do not run them against a production database without a separate migration and backup plan. Never use a database reset to deploy migrations.

An earlier test deployment used Vercel's **Production** environment with a Supabase test project; the current Production database mapping has not been verified. Preview has separately exercised email and phone sign-in and signed QStash delivery. Neither deployment is production-ready. Live payments and mainnet remain disabled. See `docs/SECURITY.md` before exposing the app to real users.

See `docs/SPEC.md` for product constraints and `docs/STATUS.md` for phase completion and external setup.
