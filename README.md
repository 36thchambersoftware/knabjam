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

For hosted databases whose certificate chain requires a custom CA, set
`DATABASE_CA_CERT` to the complete PEM certificate downloaded from the target
project's Supabase Database Settings. Remove SSL-related query parameters,
including `sslmode`, from `DATABASE_URL` when setting it; the application
enables TLS with CA and hostname verification. Scope the certificate to the
matching deployment environment, and verify a new connection after redeploying.
Do not disable certificate verification. See
[Supabase's SSL guidance](https://supabase.com/docs/guides/platform/ssl-enforcement).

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

Preview uses its own Twilio subaccount and Verify service, Redis database, and
QStash team. Use the Preview subaccount's own SID and auth token with its
service SID. A separate domain-restricted Production Resend key has been
configured and tested independently, but the running Production deployment
has not been switched to it.

Never put provider credentials in GitHub workflow files. Add them only in local ignored env files or provider secret stores.
For Preview, `auth.nabjam.app` is verified in Resend and the operator confirmed
that sign-in emails display `Nabjam` as the sender. See [Resend's Namecheap DNS guide](https://resend.com/docs/guides/dns/namecheap)
and [DMARC guidance](https://resend.com/docs/dashboard/domains/dmarc) when
managing email DNS. Sending does not create an inbox.
Set the required auth, database, and Redis variables for each Vercel environment used. For preview auth, enable Vercel system environment variables; Better Auth uses the deployment-specific `VERCEL_URL` and also trusts the current `VERCEL_BRANCH_URL` when present. `APP_URL` must still be a valid URL in Preview, but need not change for every branch. In Production, set `APP_URL` to the exact production origin. An incorrect origin causes sign-in requests to fail with `INVALID_ORIGIN`. Environment-variable changes require a redeploy.

For a custom Preview domain, set `PREVIEW_AUTH_ORIGIN` to its exact HTTPS origin
(for example `https://preview.nabjam.app`), without a path. Better Auth accepts
that origin in Preview only, alongside the deployment and branch URLs. Scope the
variable to the intended Preview branch if other Preview deployments should not
trust that origin. `preview.nabjam.app` is public and tracks the `preview` branch.
Preview uses a branch of `knabjam`, but recovery and the Production database
mapping remain unverified. The `preview` branch uses a separate US QStash team.
Older deployments were removed, but a restored deployment could retain shared
credentials; review its configuration before restoring it.

After deploying a stable, reachable preview URL, create a QStash schedule that sends a POST to `QSTASH_OUTBOX_URL`; for example, `*/2 * * * *` runs every two minutes. Configure a separate database, QStash team, signing keys, and schedule per environment, and select the US region. Do not include sensitive data in scheduler payloads or headers. The Preview team's two-minute schedule is enabled; monitor usage and failures. Protecting the preview with Vercel deployment authentication may prevent QStash from reaching it; configure an appropriate secure bypass before testing.

The worker verifies QStash's signature and requires the incoming request URL to
match `QSTASH_OUTBOX_URL`; send requests directly to that URL without redirects.
For HTTP 401 failures, the worker logs only a fixed rejection reason:
`missing_signature`, `destination_mismatch`, or `invalid_signature`. Check that
reason in Vercel runtime logs without sharing headers, signatures, or secrets.
For signature failures, a second fixed category distinguishes signed URL or body
mismatches from other signature or claim failures; it never includes raw errors.
This check does not replace separate signing keys per environment. Its handlers
must perform database-only effects using the supplied transaction; unknown event
types remain pending and cause a 503. No domain handlers are registered yet.
Retries and schedules count toward QStash usage; two-minute scheduling alone uses
approximately 720 messages per day.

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

#### Signing-key rotation plan

Rotation was performed on the earlier standalone Preview project with the
previous key retained. The complete plan, including revocation and rollback,
has not been rehearsed. Rotation affects the entire Supabase project, including
any other consumers of its signing keys; inventory those consumers and token
lifetimes first. Do not rotate or revoke a key without separate approval.

1. Prepare a new ES256 private JWK for the target environment and import it as
   a standby signing key using the Supabase instructions above. Keep both
   private keys in approved secret storage; never print them.
2. Coordinate Supabase's key rotation and the Vercel secret update and
   redeployment. Supabase says rotation retains trust in the previous key,
   while its Auth server begins signing with the new one. Nabjam signs its own
   tokens, so its deployments must also be updated. Inventory older deployments
   and other issuers that could still use the old key.
3. Verify new tokens and private-channel allow/deny behavior, plus other
   affected Supabase APIs, without exposing tokens. Keep the prior key for
   rollback until all issuers have switched and their outstanding tokens and
   other dependencies have been accounted for. The five-minute Nabjam token
   lifetime alone does not determine when other consumers' tokens expire.
4. Only after a separately approved verification, revoke the old key according
   to [Supabase's rotation guidance](https://supabase.com/docs/guides/auth/signing-keys#rotating-and-revoking-keys).
   In an active compromise, prioritize incident containment over a planned
   overlap and assess all affected services. External JWKS caches can delay
   revocation; Realtime channel permissions are cached until token refresh or
   expiry. Test the actual recovery and disconnection behavior rather than
   assuming immediate revocation everywhere.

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

The operator reported configuring Production with the intended restricted database login and verified sign-in and signed QStash delivery. Preview separately exercised email and phone sign-in and signed QStash delivery. Neither deployment is production-ready. Live payments and mainnet remain disabled. See `docs/SECURITY.md` before exposing the app to real users.

### Production rollout checklist

This is a checklist for Production configuration and verification. Record
results in `docs/STATUS.md` without
recording credentials, session tokens, contact details, or connection URLs.
Complete the outstanding Phase 0 checks before treating Production as ready.

1. **Identify and isolate environments.** For a new environment or connection
   change, privately verify the Supabase project and restricted login; project
   names alone are not proof. Confirm Preview and Production databases and
   provider credentials are appropriately isolated, including QStash signing
   keys. The operator confirmed configuring Production with `knabjam_app` and
   reported successful sign-in and signed delivery; the running role was not
   independently observed. Do not change Production without approval.
2. **Prepare recovery before mutations.** After the Supabase upgrade, the
   operator reported backups available for Preview and the intended Production
   project. Verify retention and recovery for each project. Rehearse a
   Preview restore to an isolated project, verify the restored data and
   application access, and separately verify Production backup and recovery
   before launch. Obtain approval before provisioning a restore target or
   copying data. Never restore over a live project as a test. Database backups
   omit Storage objects; daily backups omit custom role passwords. Plan their
   recovery separately.
3. **Prepare the database.** Confirm the Production project and its migration
   history, take and verify an appropriate backup, and review pending
   migrations and a dry run. Apply migrations only with explicit approval and
   a separate administrative connection; never reset the database. Verify the
   restricted `knabjam_app` login, pooler access, grants, forced RLS and API-role
   separation as described in
   [ADR 0002](docs/adr/0002-restricted-runtime-role.md). Set its unique
   password privately using the
   [password runbook](docs/database-password-rotation.md). Plan and approve
   rollback before switching the runtime connection.
4. **Configure providers and deploy.** Prepare environment-scoped auth, email,
   SMS, Redis and QStash credentials in provider secret stores; set the exact
   Production `APP_URL` and outbox destination. Changing an existing auth
   secret can affect sessions; assess existing consumers first. Set the
   restricted transaction-pooler `DATABASE_URL` only after its checks pass;
   never put migration credentials in the runtime environment. Redeploy after
   approved Vercel environment changes. Confirm the deployment and database
   schema are compatible before routing traffic.
5. **Verify the deployed environment.** Independently test sign-in, email and
   phone verification, sign-out, cookies, CSP, CSRF/origin handling, proxy/IP
   trust and rate limiting. Test an unsigned QStash request is rejected and an
   authorized delivery succeeds with the intended destination and isolated
   keys. Schedule jobs only after approval. Review permissions, secret and
   dependency alerts, logs, retention and monitoring; do not put secrets or
   contact details in test output.
6. **Gate Realtime separately.** Before enabling a feature, disable public
   Realtime access, configure a separate signing key, audit exposed schemas
   and other Supabase APIs, and test own-topic access plus denial of other
   topics and public channels. Plan rotation and revocation. Repeat these
   checks in Production; Preview results do not prove Production is safe.

For an incident, stop rollout and relevant schedules, preserve diagnostic
evidence without secrets, and use the pre-approved rollback plan. Reverting a
deployment does not undo database changes; verify schema and credential
compatibility before reverting. Restore data only after separate approval and
an assessment of data loss and downtime.

See `docs/SPEC.md` for product constraints and `docs/STATUS.md` for phase completion and external setup.
