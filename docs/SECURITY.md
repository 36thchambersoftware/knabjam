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
| Spoofed client IP or limiter outage | Versioned and auth routes fail closed when a valid IP or distributed limiter is unavailable. Three Preview token requests with no forwarded IP and two spoofed IPs shared a rate-limit bucket. | Complete deployed proxy and authentication-limiter verification; the three-request check does not cover every proxy configuration. Do not expose the app directly behind an untrusted proxy. |
| Unauthorized database access | Application tables enable and force RLS without end-user policies. The hosted test project has the non-login, non-bypass `knabjam_runtime` group and `knabjam_app` login role with explicit grants and role-scoped policies. A read-only audit through the shared transaction pooler verified role attributes, membership, effective grants, PUBLIC table ACLs, ownership and policies for the 13 application tables. Local isolated Postgres tests exercise foundation writes and the outbox worker under the restricted role. | An earlier test deployment used administrative `postgres`; the current Production mapping is unverified. Verify the remaining restricted-role application flows, additional client access paths and deployed auth and worker flows before switching any runtime connection. Never expose a privileged database credential to clients. |
| Duplicate mutations or lost events | Idempotency and event enqueue helpers operate in the caller's transaction; the outbox worker locks deliveries and atomically commits database-only handlers. Local tests cover replay, rollback, concurrency, retries, and immutable events. Hosted tests exercised idempotency and concurrent outbox processing through the restricted role. A signed delivery to Preview configured with the restricted connection returned HTTP 204. | Implement real event consumers and idempotent external delivery before enabling those features. |
| Sensitive data leakage | Environment files are ignored; Twilio diagnostics log numeric status and error codes, not phone numbers or codes. | Audit provider, framework, and application logs for contact details and credentials; configure retention and access controls. |
| Malicious or unauthorized job calls | The QStash callback verifies the signature, body and configured destination; the deployed endpoint rejected an unsigned request and a scheduled delivery returned HTTP 204. Database row locks prevent duplicate transactional handling. | Verify signing-key isolation and rotation; external side effects need their own idempotency controls. |
| Unsafe Realtime access | The API issues non-cacheable, short-lived ES256 tokens using a stable UUID mapping. Preview has public Realtime disabled and a separate signing key; hosted tests verified own-topic broadcast and Presence, denial of another user's topic and a public topic, and no user or session rows through the Data API. Preview has no Storage buckets or policies on its buckets and objects tables; RLS is enabled and neither API role bypasses it or inherits table ownership. The `pg_graphql` extension is disabled. | Storage and GraphQL API behavior has not been tested live. Verify other exposed Supabase APIs, environment isolation, and separate keys and private-channel authorization per environment before enabling features. Plan key rotation and revocation; tokens remain valid until expiry after sign-out. |
| Browser injection and cross-site attacks | Better Auth has origin checks; inputs at existing boundaries use Zod. A nonce-based CSP is added by Next.js Proxy, with nonces on production scripts/styles and development-only eval and inline-style allowances. The app also sets `nosniff`, frame denial, and a referrer policy. | Verify CSP behavior and headers on a deployed Preview, review third-party scripts, and complete deployed CSRF/origin checks. Nonce CSP requires dynamic rendering and reduces static/CDN caching. |
| Compromised dependencies or credentials | Dependencies are pinned, local secret files are ignored, and the operator enabled GitHub Dependabot alerts, secret scanning, and push protection. | Review dependency alerts on the scanned branch, verify deployed-branch coverage, restrict provider access, rotate credentials, and configure alerting. |
| Data loss | Local migrations are versioned. The Preview project's Supabase Free plan does not include scheduled project backups; the operator treats Preview data as disposable for now. | Revisit Preview backups before relying on its data; verify Production backup configuration and test a restore before production. Migrations alone are not data backups. |

## Deployment gate

Preview and production are not approved merely because local checks pass. Verify
the hosted database role and RLS, proxy/IP configuration, provider permissions,
secret isolation, TLS, logging, backups, and the remaining controls above.
Live payments and mainnet remain disabled by default.

On public Preview, HTTP redirected to HTTPS and responses included HSTS and the
configured browser security headers. After the operator disabled Vercel's
Preview feedback toolbar and Preview redeployed, browser checks of the homepage
and sign-in page found no toolbar script or CSP violations. Do not weaken CSP
just to enable the toolbar. These checks do not replace complete authenticated
browser-flow, TLS, or CSRF verification.

Supabase database backups do not include Storage objects, and daily backups omit
custom role passwords. Include object recovery and restricted-login credential
reset in the restore procedure when applicable; test restoration on an
isolated project, not the live database.
