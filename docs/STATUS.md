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
- [x] Roll out the Nabjam brand changes to Preview. The operator confirmed that a Preview sign-in email displays `Nabjam` as the sender.
- [x] Configure `preview.nabjam.app` on the dedicated `preview` branch. The operator verified sign-in; public homepage and health checks returned HTTP 200, and the unsigned outbox endpoint returned HTTP 401.
- [ ] TODO(phase-0): Confirm database and provider isolation before relying on environment separation. The operator confirmed Preview uses `knabjam-preview`; the Production database mapping and QStash signing-key isolation remain unverified.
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
- [ ] TODO(phase-0): Verify environment isolation and all exposed Supabase client paths, plan signing-key rotation and revocation, and configure and test separate Realtime keys and private-channel access for each environment before enabling Realtime features.
- [x] The operator disabled public Realtime access in `knabjam-preview`, imported and activated an ES256 signing key, retained the previous key for rollback, and configured the signing secret for Vercel Preview.
- [x] The operator checked the Preview project's exposed `public` and `graphql_public` schemas: all 13 API-accessible application tables have forced RLS, their policies target only `knabjam_runtime`, and neither API role is a runtime member. API roles had function execution grants for GraphQL and two trigger-only functions. The hosted Realtime message policies matched the intended per-user read and write policies.
- [x] The operator verified Preview's signed token could send and receive a private broadcast and Presence; another user's topic and a public topic were denied. The Data API returned no user or session rows for that token, and an anonymous token request returned HTTP 401.
- [x] The operator checked Preview Storage: there are no buckets or policies on `storage.buckets` or `storage.objects`. RLS is enabled but not forced on both tables; `anon` and `authenticated` are neither superusers nor RLS-bypass roles and do not inherit table ownership. Both roles have at least one table grant; individual grants and live Storage API behavior were not tested.
- [x] The operator confirmed the `pg_graphql` extension is not enabled in Preview. Its API was not tested live; other exposed access paths remain to be verified.
- [ ] TODO(phase-1): Before adding a browser Realtime client, allow only the required Supabase connection origins in CSP and test the deployed policy; the current `connect-src 'self'` blocks direct browser connections to Supabase.
- [ ] TODO(phase-0): Provision a restricted hosted login and verify role grants, RLS behavior, and application flows before changing the hosted runtime connection.
- [x] Confirm all 13 application tables in the hosted test project have forced RLS enabled; 11 now have runtime-only policies and two have no policies.
- [x] In the hosted test project, `authenticated` and `anon` roles could not see rows in the user table; other access paths and the server role remain to be verified.
- [x] Version a non-login, non-bypass runtime group role with narrow grants and role-scoped RLS policies; test foundation operations and the outbox worker using it in the isolated local Postgres database.
- [x] Create the local `knabjam_app` login without a password and verify its inherited grants and restricted role attributes.
- [x] Apply the `knabjam_app` login migration to the hosted test project; a post-apply dry-run reports no pending migrations.
- [x] Connect to the hosted test project's shared transaction pooler as `knabjam_app`; audit the 13 application tables' effective runtime grants, PUBLIC table ACLs, ownership, forced RLS, and role-scoped policies, and confirm the API roles are not runtime members.
- [x] The operator signed in locally using the restricted hosted connection and saw their existing phone verification state.
- [x] The operator subsequently configured local Supabase and confirmed local sign-in.
- [x] The operator rotated the hosted `knabjam_app` password, updated the local connection, configured the Preview-only `DATABASE_URL` with that connection, and signed in to the redeployed Preview as an existing user.
- [x] Exercise idempotency replay and conflict handling, feature flag versioning and audit, and concurrent outbox processing directly through the restricted hosted connection. The approved test left labeled synthetic records, including a disabled test flag and a delivered event.
- [x] Verify an end-to-end signed QStash delivery through the Preview configured with the restricted hosted connection: the operator reported HTTP 204 and stopped the temporary Preview schedule. See `docs/adr/0002-restricted-runtime-role.md` for remaining switch criteria.
- [x] Add nonce-based CSP through Next.js Proxy; production CSP does not allow inline scripts or eval.
- [x] Check the public Preview's script CSP: two responses used distinct nonces matching every script tag and omitted `unsafe-inline` and `unsafe-eval`. A cookie-bearing sign-out request from an untrusted origin returned HTTP 403.
- [x] Check public Preview transport and baseline headers: HTTP redirected to HTTPS; the HTTPS response included HSTS, `nosniff`, frame denial, and a referrer policy.
- [x] Check Preview API rate limiting with no `X-Forwarded-For` header and two different spoofed values: all three unauthenticated token requests returned HTTP 401 and the reported remaining quota decreased from 99 to 98 to 97. This is evidence that those requests shared a rate-limit bucket, not a complete proxy or authentication-limiter audit.
- [x] Check an unauthenticated cross-origin request to the Preview Realtime token endpoint: GET returned HTTP 401 and OPTIONS returned HTTP 204, neither with an `Access-Control-Allow-Origin` header. Authenticated cross-origin behavior and other endpoints remain unverified.
- [x] The operator inspected the Preview session-token cookie in the browser: `Secure` and `HttpOnly` were enabled, and `SameSite` was `Lax`. No cookie value was shared.
- [x] The operator successfully signed out and signed back in through the public Preview in a browser.
- [x] Verify the Vercel Preview feedback toolbar is disabled on a new deployment. After the operator disabled it for Pre-Production and Preview redeployed, browser checks of the homepage and sign-in page found no `vercel.live` script or CSP violations.
- [ ] TODO(phase-0): Complete deployed CSP and CSRF/origin verification, including legitimate browser flows and other relevant requests; nonce CSP requires dynamic rendering.
- [x] Add automated Postgres integration coverage for migration application, idempotency, outbox atomicity, append-only events, and default-deny RLS.
- [x] Document the initial security threat model in `docs/SECURITY.md`.
- [ ] TODO(phase-0): Verify the outstanding security controls and deployment gates listed in `docs/SECURITY.md`.
- [x] The operator checked the Preview project's Supabase backup page: its Free plan does not include scheduled project backups. No backup or restore test was performed; Production's backup configuration remains unverified.
- [x] The operator chose to treat Preview data as disposable for now; Preview has no verified backup or recovery procedure.
- [ ] TODO(phase-0): At Production setup, upgrade Supabase and configure backups for Preview and Production. Rehearse an isolated restore using Preview, then separately verify Production backups and recovery before production. Preview data remains disposable until protected.
- [x] The operator enabled GitHub Dependabot alerts, secret scanning, and push protection. The initial Security view showed 17 open Dependabot alerts and no open secret-scanning alerts.
- [ ] TODO(phase-0): Review and remediate applicable Dependabot alerts, verify scanning coverage for deployed branches, and monitor future alerts. No secret-scanning alerts is not proof that no secrets have leaked.
- [x] Update workspace Vitest from 3.2.4 to 4.1.12 for the reported Vitest advisories; this also removes `tinypool` from the dependency graph. Use a scoped override for Drizzle's legacy loader to resolve patched esbuild 0.25.12. Workspace tests, typechecking, lint, build, Drizzle checks, and isolated Postgres migrations/tests passed locally. GitHub alerts remain open until the changes reach the branch GitHub scans; review the override when upgrading Drizzle Kit.
- [x] Verify the Node 22 CI workflow on a Preview branch push with the updated dependency versions. GitHub Actions passed for commit `bb078da`.
- [x] The operator confirmed all 17 alerts remain open. The remote default branch is `main`, which still specifies Vitest 3.2.4; Preview specifies 4.1.12 and has not been merged into `main`. Verify the alerts again after the fixes reach the scanned branch; do not merge to Production without separate approval.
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
- [ ] TODO(phase-0): Complete deployed security checks for Vercel Preview. Existing-user sign-in, new-user email and phone verification, and signed QStash delivery worked with the configured restricted Preview connection. The Vercel Production database mapping is unverified and is not production-ready.
