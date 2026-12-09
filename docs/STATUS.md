# Delivery status

## Phase 0 — Foundation

- [x] Monorepo structure, package manager pin, and CI workflow.
- [x] Supabase local configuration and versioned SQL migration.
- [x] Better Auth email and phone OTP integration points.
- [x] Session-aware homepage navigation and sign-out.
- [x] Hono API mounted in the Next.js App Router, OpenAPI 3.1, problem details, idempotency/outbox foundations, and Upstash rate limiting.
- [x] Shared accessible UI primitives and initial responsive design system.
- [x] Setup documentation and environment template.
- [x] PWA manifest with 192px and 512px icons; Chromium reports no local installability errors.
- [x] Run GitHub Actions on the hosted repository; lint, typecheck, isolated Postgres migrations/tests, and build passed on Node 22.
- [x] The operator verified sign-in on branch and deployment-specific test URLs; this does not satisfy the separate current Preview deployment gate below.
- [x] Deploy and verify the returning-user fix on the public test site.
- [x] Verify a new user's email and phone verification in Preview. The operator verified `auth.nabjam.app` in Resend, configured the Preview sender, and completed signup and phone verification with a separate test account.
- [ ] TODO(phase-0): Roll out the Nabjam brand changes to Preview and update its `EMAIL_FROM` display name; verify the resulting sign-in email.
- [ ] TODO(phase-0): Configure and verify the public `preview.nabjam.app` domain on the dedicated Preview branch. It will temporarily share the hosted test database; isolate it before relying on separation from the existing test site.
- [ ] TODO(phase-0): Create provider credentials for production email, SMS verification, and hosted rate limiting; set secrets in Vercel.
- [x] Apply local Supabase migrations against Postgres.
- [x] Apply Supabase migrations through `0003` to the separate hosted test project.
- [x] Apply the restricted-role and private-Realtime migrations to the linked hosted test project; remote migration history confirms all three.
- [x] Implement the signed QStash outbox worker and transactional retries; unknown events remain pending.
- [x] Configure a QStash schedule against the deployed test endpoint; a delivery returned HTTP 204.
- [x] Rotate the test QStash signing keys and verify delivery after rotation.
- [ ] TODO(phase-1): Register transactional consumers when domain events are introduced; external delivery requires separate idempotent handlers.
- [x] Add authenticated, short-lived Realtime-compatible JWT issuance with a stable UUID identity mapping.
- [x] Add versioned private Realtime policies for the current user's broadcast/presence topic; bind policy access to both `auth.uid()` and the row's channel topic. Local transaction checks deny other-user reads and writes.
- [ ] TODO(phase-0): Import and secure an ES256 signing key per environment, disable public Realtime access, and verify private-channel authorization against the hosted project before enabling Realtime.
- [ ] TODO(phase-0): Provision a restricted hosted login and verify role grants, RLS behavior, and application flows before changing the hosted runtime connection.
- [x] Confirm all 13 application tables in the hosted test project have forced RLS enabled; 11 now have runtime-only policies and two have no policies.
- [x] In the hosted test project, `authenticated` and `anon` roles could not see rows in the user table; other access paths and the server role remain to be verified.
- [x] Version a non-login, non-bypass runtime group role with narrow grants and role-scoped RLS policies; test foundation operations and the outbox worker using it in the isolated local Postgres database.
- [x] Create the local `knabjam_app` login without a password and verify its inherited grants and restricted role attributes.
- [x] Apply the `knabjam_app` login migration to the hosted test project; a post-apply dry-run reports no pending migrations.
- [x] Connect to the hosted test project's shared transaction pooler as `knabjam_app`; audit the 13 application tables' effective runtime grants, PUBLIC table ACLs, ownership, forced RLS, and role-scoped policies, and confirm the API roles are not runtime members.
- [x] The operator signed in locally using the restricted hosted connection and saw their existing phone verification state.
- [x] The operator rotated the hosted `knabjam_app` password, updated the local connection, configured the Preview-only `DATABASE_URL` with that connection, and signed in to the redeployed Preview as an existing user.
- [x] Exercise idempotency replay and conflict handling, feature flag versioning and audit, and concurrent outbox processing directly through the restricted hosted connection. The approved test left labeled synthetic records, including a disabled test flag and a delivered event.
- [ ] TODO(phase-0): Verify an end-to-end signed QStash delivery using the restricted hosted connection before replacing the hosted test site's administrative connection; see `docs/adr/0002-restricted-runtime-role.md`.
- [x] Add nonce-based CSP through Next.js Proxy; production CSP does not allow inline scripts or eval.
- [ ] TODO(phase-0): Verify nonce CSP and CSRF/origin behavior on a deployed Preview; nonce CSP requires dynamic rendering.
- [x] Add automated Postgres integration coverage for migration application, idempotency, outbox atomicity, append-only events, and default-deny RLS.
- [x] Document the initial security threat model in `docs/SECURITY.md`.
- [ ] TODO(phase-0): Verify the outstanding security controls and deployment gates listed in `docs/SECURITY.md`.
- [ ] TODO(phase-1): Add Twilio Lookup checks and broader phone/IP/device anti-bot policy before free-pack claims.
- [ ] TODO(phase-1): Support offline browsing of a user's binder once binder data is available.

No live payment, crypto, or mainnet integrations are enabled.

## Local validation

- [x] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm exec drizzle-kit check --config packages/db/drizzle.config.ts`.
- [x] `pnpm install --frozen-lockfile` and Postgres integration tests passed locally on Node 25. The Node 22 CI workflow also passed for commit `238b79d`.
- [x] Local migrations applied without resetting existing accounts; Better Auth initialization and database-backed rate limiting verified.
- [x] Applied the restricted-role and private-Realtime migrations locally without resetting accounts; local app user-row count remained unchanged.
- [x] Local email sign-in and phone verification exercised with provider accounts.
- [x] Deployed test site health and rate limiting responded; email and phone sign-in were verified by the operator.
- [ ] TODO(phase-0): Complete verification of the Vercel Preview deployment, including signed QStash delivery and deployed security checks. Existing-user sign-in and new-user email and phone verification worked after redeploying with the restricted Preview connection. The separate public test site uses Vercel's Production environment and a Supabase preview project; it is not production-ready.
