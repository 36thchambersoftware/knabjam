# ADR 0001: Phase 0 foundation architecture

- Status: accepted
- Date: 2026-12-08

## Context

The product requires a replaceable service boundary, a transactional relational source of truth, and a public API shared by the first-party web client and third parties.

## Decision

Use pnpm workspaces and Turborepo, with Next.js App Router for the web app, Hono for versioned API routes, Better Auth on the same Supabase Postgres database, and Drizzle SQL migrations. Keep external email, phone verification, and rate limiting behind adapters. Store immutable domain events in a transactional outbox.

QStash is the selected provider for durable outbox delivery. A signed scheduled request triggers a bounded Postgres dispatcher. Registered handlers perform database-only effects in the same transaction that marks an event delivered; failed handlers roll back and retry with backoff. Unregistered event types remain pending and report an error. Domain consumers and external deliveries require separate implementation and idempotent downstream handling.

Better Auth account IDs remain unchanged. Each account has a separate, stable,
unique UUID for Supabase Realtime JWT subjects. The authenticated API issues
ES256 tokens lasting at most five minutes and no longer than the session. A
server-controlled key must be imported into Supabase separately per environment.
These tokens use the `authenticated` database role, so grants and RLS must be
reviewed across all exposed Supabase APIs, not just Realtime.

## Consequences

Local development needs a Docker-compatible runtime. Provider-backed OTP and distributed rate limiting need credentials and are unavailable until configured. No service is replaced with an in-memory or success-shaped fallback.
