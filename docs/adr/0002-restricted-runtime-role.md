# ADR 0002: Restricted database runtime role

- Status: restricted login configured for Preview and Production; recovery testing remains open
- Date: 2026-12-09

## Context

An earlier public test deployment connected to a hosted test database as the
administrative `postgres` role. The `postgres` role bypasses RLS and has
privileges well beyond those needed by the application. Client-facing `anon` and
`authenticated` roles must remain denied by default.

## Decision

Use a dedicated server-only runtime login with no superuser, role creation,
database creation, replication, or RLS-bypass privileges. Keep schema
migrations on a separate administrative connection. Grant the runtime role
only the table operations needed by implemented server functionality, with RLS
policies explicitly scoped to that role. Never grant the role to `anon`,
`authenticated`, or the Supabase API authenticator.

Versioned migrations create a non-login `knabjam_runtime` group role with
these initial grants and policies, plus a `knabjam_app` login role that
inherits those grants without being allowed to `SET ROLE`. The login is created
without assigning or changing a password; set and verify its credential
separately through the provider's secure workflow before use.

| Tables | Operations |
| --- | --- |
| `user`, `session`, `account`, `verification`, `rateLimit` | SELECT, INSERT, UPDATE, DELETE |
| `idempotency_records`, `outbox_deliveries`, `feature_flags` | SELECT, INSERT, UPDATE |
| `outbox_events`, `audit_log`, `config_versions` | SELECT, INSERT |

No runtime access is proposed yet for `profiles` or `role_assignments`; add
only the operations needed when their features are implemented. The runtime
role remains privileged to process application data; RLS policies for it do not
replace authorization in the public API.

## Validation and remaining work

An isolated Postgres database applies the actual migration. Tests verify the
role attributes and grants, verify the `knabjam_app` membership is inherited
but not settable, execute foundation writes with `SET ROLE knabjam_runtime`,
and run the outbox worker under the restricted role. Tests also verify that
ungranted profile, audit-delete and outbox-event-update operations fail, and
that no Supabase API role is a member of the runtime group. The test
membership grants are temporary and either rolled back or explicitly revoked.
The hosted login successfully connected through the shared transaction pooler.
A read-only catalog audit confirmed expected role attributes and membership,
effective runtime table privileges, PUBLIC table ACLs, ownership, forced RLS,
and runtime-only policies for the 13 application tables. The API roles are not
members of the runtime group. The operator also signed in locally through the
restricted connection and saw their existing phone verification state. With
operator approval, hosted tests verified concurrent idempotent replays and
conflict handling, feature flag versioning and audit, and concurrent
database-only outbox processing. They left labeled synthetic records, including
a disabled flag and a delivered event. After configuring the restricted
connection for Vercel Preview, the operator verified existing-user sign-in and
new-user email and phone verification on a redeployed Preview. A subsequent
signed QStash delivery to the public custom Preview domain returned HTTP 204;
the temporary schedule was stopped. An unsigned request returned HTTP 401.
The operator later confirmed configuring Production with `knabjam_app` and
reported successful sign-in and signed QStash delivery. Both hosted
environments also received the API-role grant-revocation migration; catalog
checks confirmed the checked grants were removed while runtime access was
preserved. The running Production connection's role was not independently
observed. See [STATUS.md](../STATUS.md) for the detailed evidence and scope.

Before switching any deployed app connection, verify its current target and
role, client access paths beyond the audited tables, and that migrations use a
separate administrative connection. Define rollback and incident procedures,
then verify each environment independently.
