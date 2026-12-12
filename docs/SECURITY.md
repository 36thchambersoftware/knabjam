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
| Spoofed client IP or limiter outage | Versioned and auth routes fail closed when a valid IP or distributed limiter is unavailable. Three Preview token requests with no forwarded IP and two spoofed IPs shared a rate-limit bucket. Invalid phone OTP requests with varied spoofed headers yielded three HTTP 400 responses followed by HTTP 429. Six sequential invalid email OTP requests yielded five HTTP 400 responses and one 429; eight concurrent invalid phone OTP requests yielded three HTTP 400 responses and five 429s. These later 429s included Better Auth's `X-Retry-After` header. No contact details were supplied or messages sent. | Verify other auth routes, concurrency cases, and deployed proxy behavior beyond these checks. Do not expose the app directly behind an untrusted proxy. |
| Unauthorized database access | Application tables enable and force RLS without end-user policies. The hosted test project has the non-login, non-bypass `knabjam_runtime` group and `knabjam_app` login role with explicit grants and role-scoped policies. A read-only audit through the shared transaction pooler verified role attributes, membership, effective grants, PUBLIC table ACLs, ownership and policies for the 13 application tables. Local isolated Postgres tests exercise foundation writes and the outbox worker under the restricted role. | An earlier test deployment used administrative `postgres`; the current Production mapping is unverified. Verify the remaining restricted-role application flows, additional client access paths and deployed auth and worker flows before switching any runtime connection. Never expose a privileged database credential to clients. |
| Duplicate mutations or lost events | Idempotency and event enqueue helpers operate in the caller's transaction; the outbox worker locks deliveries and atomically commits database-only handlers. Local tests cover replay, rollback, concurrency, retries, and immutable events. Hosted tests exercised idempotency and concurrent outbox processing through the restricted role. A signed delivery to Preview configured with the restricted connection returned HTTP 204. | Implement real event consumers and idempotent external delivery before enabling those features. |
| Sensitive data leakage | Environment files are ignored; Twilio diagnostics log numeric status and error codes, not phone numbers or codes. Better Auth's logger emits severity and allowlisted diagnostic categories, not raw messages or error arguments that may contain query parameters. | Audit deployed provider and framework logs for contact details and credentials; configure retention and access controls. Safe categories reduce diagnostic detail and do not control other logging systems. |
| Malicious or unauthorized job calls | The QStash callback verifies the signature, body and configured destination; the deployed endpoint rejected an unsigned request and a scheduled delivery returned HTTP 204. Database row locks prevent duplicate transactional handling. | Verify signing-key isolation and rotation; external side effects need their own idempotency controls. |
| Unsafe Realtime access | The API issues non-cacheable, short-lived ES256 tokens using a stable UUID mapping. Preview has public Realtime disabled and a separate signing key; hosted tests verified own-topic broadcast and Presence, denial of another user's topic and a public topic, and no user or session rows through the Data API. Preview has no Storage buckets or policies on its buckets and objects tables; RLS is enabled and neither API role bypasses it or inherits table ownership. The `pg_graphql` extension is disabled. | A subsequent live Storage and GraphQL check was inconclusive because its authentication check failed. Investigate that failure and verify other exposed Supabase APIs, environment isolation, and separate keys and private-channel authorization per environment before enabling features. Plan key rotation and revocation; tokens remain valid until expiry after sign-out. |
| Browser injection and cross-site attacks | Better Auth has origin checks; inputs at existing boundaries use Zod. A nonce-based CSP is added by Next.js Proxy, with nonces on production scripts/styles and development-only eval and inline-style allowances. The app also sets `nosniff`, frame denial, and a referrer policy. | Verify CSP behavior and headers on a deployed Preview, review third-party scripts, and complete deployed CSRF/origin checks. Nonce CSP requires dynamic rendering and reduces static/CDN caching. |
| Compromised dependencies or credentials | Dependencies are pinned, local secret files are ignored, and the operator enabled GitHub Dependabot alerts, secret scanning, and push protection. | Review dependency alerts on the scanned branch, verify deployed-branch coverage, restrict provider access, rotate credentials, and configure alerting. |
| Data loss | Local migrations are versioned. After upgrading Supabase, the operator reported available backups for Preview and the intended Production project. | Verify retention and independently test recovery; the Vercel Production database mapping remains unverified. Migrations alone are not data backups. |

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

A same-origin signed-in Preview token response was `no-store`. An actual
cross-origin browser GET from a temporary localhost page was blocked by CORS;
no cookie was visible in the browser's request headers. Earlier tests that
attempted to inject an Origin into browser requests are inconclusive: a local
diagnostic showed the automation's reported Origin differed from what the
server received. A subsequent real same-site, cross-origin POST to the
non-mutating session endpoint carried the expected untrusted Origin and the
Better Auth session cookie and returned HTTP 403; the session remained usable.
The same-origin POST returned HTTP 405, so it was not a successful-method
control. Other authenticated Origin and CSRF checks remain open; CORS is not
authorization.

Supabase database backups do not include Storage objects, and daily backups omit
custom role passwords. Include object recovery and restricted-login credential
reset in the restore procedure when applicable; test restoration on an
isolated project, not the live database.

For client-path checks, do not use the Data API root as a public-token
authentication test. [Supabase's self-hosting documentation](https://supabase.com/docs/guides/self-hosting/self-hosted-auth-keys#verifying-the-setup)
describes that OpenAPI endpoint as requiring an administrative key and says
public keys receive HTTP 403. The hosted Preview root returned HTTP 401, whose
exact cause remains unverified. A later Data API table request returned HTTP 200
with a fresh Realtime token and HTTP 401 (`PGRST301`) with its signature altered;
the request used `limit=0` and did not establish the effective role or row
access. Storage returned HTTP 200 and HTTP 400 for the same respective tokens,
but its error body was not inspected. Test each exposed service independently
with appropriate controls; an empty response alone does not establish which
role or credentials were used. Never use an administrative key to test client
authorization.

Preview's `anon` and `authenticated` roles have Storage schema usage and
effective SELECT, INSERT, UPDATE, and DELETE table privileges on both
`storage.buckets` and `storage.objects`. RLS is enabled, neither role bypasses
it or inherits ownership, and no policies were present when checked. Table
grants do not by themselves establish effective row access, and this catalog
inventory does not verify Storage API service behavior or writes.

The spec says not to log phone numbers. [Twilio documents Verify logs](https://www.twilio.com/docs/verify/viewing-logs-with-twilio-console)
that can be searched by destination phone number. Verify the project's actual
visibility, retention, access, and Verify-specific redaction options before
claiming the requirement is met; Programmable Messaging redaction must not be
assumed to cover Verify. The [Verification API reference](https://www.twilio.com/docs/verify/api/verification)
labels the destination field `PII MTL: 30 days`; that field label alone does not
establish the retention or redaction behavior of Verify logs. Twilio's [general
retention guidance](https://help.twilio.com/articles/4410585868443) describes
MTL as a minimum time to live, not an automatic deletion deadline.
