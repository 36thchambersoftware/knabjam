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
| Account takeover or OTP abuse | Better Auth issues sessions; OTP endpoints have database-backed limits and the API uses distributed IP limits. The operator checked Preview cookie attributes and tested cross-origin sign-out and phone OTP requests with same-origin controls. | These checks do not cover every authentication flow or CSRF scenario. Retest affected flows when they change; add stronger admin authentication before admin functions exist. |
| Spoofed client IP or limiter outage | Versioned and auth routes fail closed when a valid IP or distributed limiter is unavailable. Three Preview token requests with no forwarded IP and two spoofed IPs shared a rate-limit bucket. Invalid phone OTP requests with varied spoofed headers yielded three HTTP 400 responses followed by HTTP 429. Six sequential invalid email OTP requests yielded five HTTP 400 responses and one 429; eight concurrent invalid phone OTP requests yielded three HTTP 400 responses and five 429s. These later 429s included Better Auth's `X-Retry-After` header. No contact details were supplied or messages sent. | Verify other auth routes, concurrency cases, and deployed proxy behavior beyond these checks. Do not expose the app directly behind an untrusted proxy. |
| Unauthorized database access | All 13 application tables force RLS. The operator reported configuring Production with `knabjam_app` and verified sign-in and signed worker delivery. A migration removed API-role table and column grants in Preview and Production; catalog checks and targeted API requests confirmed the checked access was denied. | The Supabase-managed `supabase_admin` role still has default grants for new public tables. Review grants and RLS for tables created by other roles. Never expose a privileged database credential to clients. |
| Duplicate mutations or lost events | Idempotency and event enqueue helpers operate in the caller's transaction; the outbox worker locks deliveries and atomically commits database-only handlers. Local tests cover replay, rollback, concurrency, retries, and immutable events. Hosted tests exercised idempotency and concurrent outbox processing through the restricted role. A signed delivery to Preview configured with the restricted connection returned HTTP 204. | Implement real event consumers and idempotent external delivery before enabling those features. |
| Sensitive data leakage | Environment files are ignored; Twilio diagnostics log numeric status and error codes, not phone numbers or codes. Better Auth's logger emits severity and allowlisted diagnostic categories, not raw messages or error arguments that may contain query parameters. Tests cover application-owned failure logging; the operator inspected limited Preview log samples without finding sensitive data. | Safe categories and limited samples do not establish the contents of all provider logs or exercise every deployed failure path. Twilio Verify deletion timing remains unconfirmed. |
| Malicious or unauthorized job calls | The QStash callback verifies the signature, body and configured destination. The operator reported that the `preview` branch accepted a new Preview-team signed delivery with HTTP 204 and rejected an original-team signed delivery with HTTP 401. Old Preview deployments were removed after approval. Database row locks prevent duplicate transactional handling. | Restored deployments may retain shared credentials; verify Production isolation and key rotation, and implement idempotency for external side effects. |
| Unsafe Realtime access | The API issues non-cacheable, short-lived ES256 tokens using a stable UUID mapping. Preview and Production have separately configured signing keys. The operator reported own-topic Broadcast and Presence succeeded and another private topic and a public channel were denied in each environment. Targeted Data API reads and Storage bucket-creation and object-upload attempts were denied in both environments; `pg_graphql` was not installed. Rotation was performed on the earlier standalone Preview project while retaining the previous key. | Other service paths remain unverified. Revocation and rollback have not been rehearsed; tokens remain valid until expiry after sign-out. |
| Browser injection and cross-site attacks | Better Auth has origin checks; inputs at existing boundaries use Zod. Preview checks verified nonce CSP headers and rejection of authenticated cross-origin sign-out and empty phone OTP requests with same-origin controls. The app also sets `nosniff`, frame denial, and a referrer policy. | Retest affected browser flows when they change. These checks do not cover every CSRF scenario. Nonce CSP requires dynamic rendering and reduces static/CDN caching. |
| Compromised dependencies or credentials | Dependencies are pinned, local secret files are ignored, and the operator enabled GitHub Dependabot alerts, secret scanning, and push protection. Reviewed dependency fixes are on Preview. | Recheck default-branch alerts after an approved rollout of those fixes, address applicable remaining alerts, and monitor future alerts. |
| Data loss | Local migrations are versioned. After upgrading Supabase, the operator reported available backups for Preview and the intended Production project. | Verify retention and independently test recovery. Migrations alone are not data backups. |

## Deployment gate

Preview and production are not approved merely because local checks pass. Verify
the hosted database role and RLS, proxy/IP configuration, provider permissions,
secret isolation, TLS, logging, backups, and the remaining controls above.
Live payments and mainnet remain disabled by default.

On 2026-12-13, anonymous Preview homepage and health requests redirected to
Vercel SSO. After the operator re-added the domain exception, both returned
HTTP 200 and an unsigned outbox POST returned HTTP 401. The operator reported
repeatedly re-adding the exception, and later confirmed it was still listed
and Preview worked in a private browser. The earlier redirect remains
unexplained; an exception being removed was not established.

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

After the Preview branch cutover, a browser POST to sign out from a locally
fulfilled same-site, cross-origin page carried an untrusted Origin and a cookie
and returned HTTP 403; the session remained active. A same-origin sign-out
returned HTTP 200 and ended the session. This is a control for that flow, not a
complete CSRF audit.

With a signed-in Preview session, an empty JSON phone OTP request from a locally
fulfilled same-site, cross-origin page carried an untrusted Origin and a cookie
and returned HTTP 403; the session remained active. A same-origin empty JSON
request returned HTTP 400. Neither request included a phone number. This covers
the malformed request only, not successful OTP delivery or all CSRF scenarios.

The locally fulfilled test page produced an apparent preflight allow-origin
header that did not match direct OPTIONS requests. A later test using a real
loopback page reproduced matching browser and direct preflight responses
without that header; fulfilling the same page through Playwright routing
reproduced the apparent allow-origin header. Treat that preflight header as a
test-interception artifact, not evidence of the application's CORS policy.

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

On the new `knabjam` Preview branch, a signed-in private Realtime channel
passed Broadcast and Presence checks; another user's channel and a public
channel were denied. Anonymous and signed-in Data API requests for `user` and
`session` returned `42501`, while an altered token returned `PGRST301`.
Both API roles lack the checked data privileges on all 13 public tables, which
force RLS. A signed-in Storage bucket-creation attempt returned `AccessDenied`
and left no test bucket. A signed-in upload to a private temporary bucket also
returned `AccessDenied` and left no object record; the bucket was removed.
Other Storage operations and roles remain untested. `pg_graphql` is not
installed on this branch. See [STATUS.md](STATUS.md) for the scope of these
checks and remaining gates.

The spec prohibits phone numbers in application logs but permits necessary
provider-operated delivery records. [Twilio documents Verify logs](https://www.twilio.com/docs/verify/viewing-logs-with-twilio-console)
that can be searched by destination phone number. Programmable Messaging
redaction must not be assumed to cover Verify. The
[Verification API reference](https://www.twilio.com/docs/verify/api/verification)
labels the destination field `PII MTL: 30 days`; that field label alone does not
establish the retention behavior of Verify logs. Twilio's [general retention
guidance](https://help.twilio.com/articles/4410585868443) describes MTL as a
minimum time to live, not an automatic deletion deadline.

## Provider retention notes

These are published retention periods for specific provider records, not
verified deletion deadlines for all copies. They are inputs to a future privacy
notice, not a privacy policy or legal advice. Recheck plans, settings, and
provider documentation before publishing the notice.

| Provider and records | Published retention | Scope and limitations |
| --- | --- | --- |
| Vercel runtime logs | [One day on Pro, or 30 days with Observability Plus](https://vercel.com/docs/logs/runtime#limits). | The operator reported Pro and Observability Plus enabled; project inclusion and actual retention remain unverified. Build logs, other services, and external exports may differ. |
| Supabase API and database logs | [Seven days on Pro](https://supabase.com/docs/guides/observability/logs). | The organization was reported upgraded; verify the applicable project's plan and any exports. This is not database backup or Storage retention. |
| Resend email data and logs | [30 days on Free, Pro, and Scale](https://resend.com/pricing). | Enterprise retention is flexible. This does not establish the retention of all copies or external exports. |
| Preview QStash logs | [Three days on Free](https://upstash.com/pricing/qstash). | The operator reported that the Preview team uses the Free US region. Other plans and regions may differ. |
| Twilio Verify records | Actual retention and deletion timing are unconfirmed. The [Verification Attempts API](https://www.twilio.com/docs/verify/api/attempts) lists attempts from the last 30 days. | API query availability is not a deletion deadline. The `PII MTL: 30 days` field label is also not a deletion deadline; confirm Verify-specific retention and deletion with Twilio before finalizing disclosures. |

The operator reported being the only user; no additional team-member access
review is needed on that basis. Provider-internal access and retention of
backups or exported copies are separate matters and have not been assessed.
