# Nabjam engineering rules

- The server is authoritative for randomness, supply, ownership, prices, XP, and entitlements. Never trust client-calculated outcomes.
- The web app uses the same public API as third parties; do not bypass API authorization with direct UI-to-database access.
- Every ownership, supply, money, or XP mutation must be transactional, idempotent, and recorded in an append-only ledger.
- Never collect or store user private keys or seed phrases. Never add a platform token or purchasable virtual currency.
- Mainnet and live payments stay disabled by default. Display pack odds before opening or purchase.
- Use strict TypeScript, Zod at boundaries, Postgres/Supabase with Drizzle migrations, and vendor interfaces for replaceable services.
- Keep credentials in environment variables or provider secret stores; do not commit secrets. Use sandbox credentials and testnets.
- Never log phone numbers in application logs; necessary provider-operated delivery records may include them.
- Follow `docs/SPEC.md`; finish and validate one phase before moving to the next. Mark incomplete work `TODO(phase-N)` in `docs/STATUS.md`.
