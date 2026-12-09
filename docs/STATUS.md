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
- [ ] TODO(phase-0): Configure and verify a Vercel Preview deployment.
- [ ] TODO(phase-0): Deploy and verify the returning-user phone verification fix; confirm Preview sign-in and phone verification end to end.
- [ ] TODO(phase-0): Deploy and verify Preview authentication on both deployment-specific and branch URLs.
- [ ] TODO(phase-0): Create provider credentials for production email, SMS verification, and hosted rate limiting; set secrets in Vercel.
- [x] Apply local Supabase migrations against Postgres.
- [x] Apply Supabase migrations through `0003` to the separate hosted test project.
- [x] Implement the signed QStash outbox worker and transactional retries; unknown events remain pending.
- [x] Configure a QStash schedule against the deployed test endpoint; a delivery returned HTTP 204.
- [x] Rotate the test QStash signing keys and verify delivery after rotation.
- [ ] TODO(phase-1): Register transactional consumers when domain events are introduced; external delivery requires separate idempotent handlers.
- [x] Add authenticated, short-lived Realtime-compatible JWT issuance with a stable UUID identity mapping.
- [ ] TODO(phase-0): Import and secure an ES256 signing key per environment, disable public Realtime access, and verify private-channel policies and end-to-end authorization before enabling Realtime.
- [ ] TODO(phase-0): Verify the hosted database role and RLS behavior against a preview deployment.
- [x] Add automated Postgres integration coverage for migration application, idempotency, outbox atomicity, append-only events, and default-deny RLS.
- [x] Document the initial security threat model in `docs/SECURITY.md`.
- [ ] TODO(phase-0): Verify the outstanding security controls and deployment gates listed in `docs/SECURITY.md`.
- [ ] TODO(phase-1): Add Twilio Lookup checks and broader phone/IP/device anti-bot policy before free-pack claims.
- [ ] TODO(phase-1): Support offline browsing of a user's binder once binder data is available.

No live payment, crypto, or mainnet integrations are enabled.

## Local validation

- [x] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm exec drizzle-kit check --config packages/db/drizzle.config.ts`.
- [x] `pnpm install --frozen-lockfile` and Postgres integration tests passed locally on Node 25. The Node 22 CI workflow also passed for commit `238b79d`.
- [x] Local migrations applied through `0003` without resetting existing accounts; Better Auth initialization and database-backed rate limiting verified.
- [x] Local email sign-in and phone verification exercised with provider accounts.
- [x] Deployed test site health and rate limiting responded; email and phone sign-in were verified by the operator.
- [ ] TODO(phase-0): Set up and verify an actual Vercel Preview deployment. The currently deployed test site uses Vercel's Production environment and a separate Supabase preview project; it is not production-ready.
