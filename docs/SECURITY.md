# Security threat model

This is a Phase 0 baseline, not a security audit or production approval. Review it
when trust boundaries, integrations, or data flows change. Use the
[OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/)
and [OWASP API Security Top 10](https://owasp.org/API-Security/) as review
checklists; the controls below do not claim compliance.

## Assets and trust boundaries

- Accounts, sessions, verified contact details, and provider credentials.
- Immutable audit and configuration history, idempotency records, and outbox events.
- Future ownership, supply, entitlements, payment, and XP ledgers.
- Browser clients and third-party API clients are untrusted. The server validates
  requests and is authoritative for state changes.
- Better Auth, Supabase/Postgres, Resend, Twilio, Upstash, and Vercel are separate
  service boundaries. Secrets stay in server environment variables or provider
  secret stores, never in client bundles or logs.

## Phase 0 threats and controls

| Threat | Current control | Remaining work |
| --- | --- | --- |
| Account takeover or OTP abuse | Better Auth issues sessions; OTP endpoints have database-backed limits and the API uses distributed IP limits. | Verify cookie, origin and CSRF behavior in the deployed environment; add stronger admin authentication before admin functions exist. |
| Spoofed client IP or limiter outage | Versioned and auth routes fail closed when a valid IP or distributed limiter is unavailable. | Verify proxy header trust on the actual deployment; do not expose the app directly behind an untrusted proxy. |
| Unauthorized database access | Application tables enable and force RLS without end-user policies. Local integration tests check this baseline. | Configure and test a least-privilege server role and specific policies against the hosted project. Never expose a privileged database credential to clients. |
| Duplicate mutations or lost events | Idempotency and event enqueue helpers operate in the caller's transaction; the outbox worker locks deliveries and atomically commits database-only handlers. Local tests cover replay, rollback, concurrency, retries, and immutable events. A scheduled test delivery returned HTTP 204. | Implement real event consumers and idempotent external delivery before enabling those features. |
| Sensitive data leakage | Environment files are ignored; Twilio diagnostics log numeric status and error codes, not phone numbers or codes. | Audit provider, framework, and application logs for contact details and credentials; configure retention and access controls. |
| Malicious or unauthorized job calls | The QStash callback verifies the signature, body and configured destination; the deployed endpoint rejected an unsigned request and a scheduled delivery returned HTTP 204. Database row locks prevent duplicate transactional handling. | Verify signing-key isolation and rotation; external side effects need their own idempotency controls. |
| Unsafe Realtime access | Authenticated API issues non-cacheable, short-lived ES256 tokens using a stable UUID mapping; existing application tables deny end-user access by default. | Import and secure separate server signing keys; disable public Realtime, implement private channel policies, and verify grants and RLS for every exposed Supabase API before enabling Realtime. Tokens remain valid until expiry after sign-out. |
| Browser injection and cross-site attacks | Better Auth has origin checks; inputs at existing boundaries use Zod. The web app sets `nosniff`, frame denial, and a referrer policy. | Add and validate a deployment-compatible CSP and CSRF coverage; review third-party scripts and deployed headers. |
| Compromised dependencies or credentials | Dependencies are pinned and local secret files are ignored. | Enable dependency and secret scanning, restrict provider access, rotate credentials, and configure alerting. |
| Data loss | Local migrations are versioned. | Configure hosted backups and test a restore before production. |

## Deployment gate

Preview and production are not approved merely because local checks pass. Verify
the hosted database role and RLS, proxy/IP configuration, provider permissions,
secret isolation, TLS, logging, backups, and the remaining controls above.
Live payments and mainnet remain disabled by default.
