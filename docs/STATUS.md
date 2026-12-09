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
- [ ] TODO(phase-0): Configure GitHub Actions on the hosted repository and connect the Vercel project to enable preview deployments.
- [ ] TODO(phase-0): Create provider credentials for production email, SMS verification, and hosted rate limiting; set secrets in Vercel.
- [x] Apply local Supabase migrations against Postgres.
- [x] Implement the signed QStash outbox worker and transactional retries; unknown events remain pending.
- [ ] TODO(phase-0): Configure and verify a QStash schedule against a deployed endpoint.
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
- [x] `pnpm install --frozen-lockfile` and Postgres integration tests passed locally on Node 25; the Node 22 CI workflow remains unverified until pushed and run.
- [x] Local migrations applied through `0003` without resetting existing accounts; Better Auth initialization and database-backed rate limiting verified.
- [x] Local email sign-in and phone verification exercised with provider accounts.
