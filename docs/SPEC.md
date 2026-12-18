# Build Nabjam

You are the lead engineer building **Nabjam**, a mobile-first web app where artists publish collectible art card sets and collectors open packs, complete sets, trade and compete. It is a spiritual successor to the former site NeonMob. Use only original branding, design and code.

## 0. How to work

- This file is the product spec. Save it as `docs/SPEC.md`, and summarize its hard rules in `.github/copilot-instructions.md`.
- Build in the phases in section 20. Finish one phase (code, migrations, tests, docs), report what works and what does not, then stop for review.
- Before using any SDK, chain or payment API, check its current official docs and pin versions. Never invent endpoints, contract addresses or library methods. If unsure, say so.
- No fake implementations presented as done. Mark stubs `TODO(phase-N)` and list them in `docs/STATUS.md`.
- Record notable decisions in `docs/adr/`.
- All terminal instructions target Ubuntu Server and macOS and use `vim` as the editor.
- Everything marked *configurable* is changeable by an admin at runtime, validated, versioned and audit-logged, with no redeploy.

## 1. Hard rules

1. The server is authoritative for randomness, supply, ownership, prices, XP and entitlements. The client only displays.
2. The web app uses the same public API that third parties use (plus first-party-only scopes). No privileged shortcuts from UI to database.
3. Every change to ownership, supply, money or XP is one database transaction, idempotent, and written to an append-only ledger.
4. Never hold user private keys or seed phrases.
5. No platform token and no purchasable virtual currency. Show real prices.
6. Mainnet and live payments are off by default. Develop on testnets and sandbox keys.
7. Pack odds are always visible before opening or buying.

## 2. Stack

- **Next.js (App Router), React, TypeScript strict**, deployed on **Vercel** (Pro plan, because this is commercial and needs frequent cron).
- **Installable PWA**, not React Native, for v1. Keep domain logic, types and the API client in separate packages so an Expo app can reuse them later.
- Monorepo (pnpm + Turborepo): `apps/web`, `packages/{core,db,api-client,ui,chains,payments,contracts,config}`.
- **Supabase** for Postgres, Storage and Realtime. Use Postgres, not MongoDB: packs, limited supply, trades and revenue splits need relational constraints and multi-row transactions.
- **Drizzle ORM** with SQL migrations. Use the Supabase transaction pooler from serverless functions. Enable Row Level Security, deny by default.
- **Better Auth** on the same Postgres for users, email and phone OTP, passkeys, 2FA and the **OAuth 2.1 Provider plugin**. Do not use Supabase's built-in OAuth server (no custom scopes). Issue short-lived Supabase-compatible JWTs for Realtime channels.
- API: Hono mounted in Next route handlers, Zod schemas, generated OpenAPI 3.1.
- UI: Tailwind, Radix primitives, Framer Motion, TanStack Query.
- Redis (Upstash) for rate limits, caches, leaderboards. Durable jobs and retries via Inngest (or QStash). Never rely on in-memory state or long-running processes on Vercel.
- Email: Resend. SMS: Twilio Verify and Lookup. Bots: Cloudflare Turnstile, Vercel BotID/WAF. Errors: Sentry. Product analytics: PostHog.
- Tests: Vitest, Playwright, fast-check, Foundry for Solidity.

Hide every vendor behind an interface so it can be swapped.

## 3. Roles

- **Guest:** browse public collections, profiles, leaderboards.
- **Collector:** verified email and phone.
- **Artist:** collector plus approved creator profile and payout setup.
- **Moderator:** content, reports, disputes.
- **Admin:** configuration, fees, flags, quests. Requires passkey or 2FA. Sensitive actions (payouts, supply fixes, fee changes) need a reason and are audit-logged.

## 4. Collections, cards, rarity

Terms: a **card** is a unique artwork design; a **copy** is one owned instance of a card; a **collection** is a set of 1 to 10,000+ cards.

Collection fields: title, slug, description, cover, card back, tags, content rating, supply type (`LIMITED` | `UNLIMITED`), pack settings, prices, on-chain settings, release date and optional end date, status (`draft → in_review → scheduled → live → sold_out | paused | retired`).

Card fields: name, number, media (image, GIF, short video, optional audio), description, rarity, quantity, optional traits, optional finish variants (foil, holo).

### Rarity (configurable tiers; seed these)

| Tier | Color | Jewel icon |
|---|---|---|
| Common | #9CA3AF grey | round |
| Uncommon | #3B82F6 blue | trillion |
| Rare | #22C55E green | square |
| Epic | #A855F7 purple | hexagon |
| Legendary | #F59E0B gold | star |
| Mythic (optional) | #EF4444 red | crown |

Draw original SVG jewels. Always pair color with icon shape and text label for color-blind users.

The artist assigns each card a tier and quantity. Warn if a higher tier is more common than a lower one. Offer an "auto-assign tiers from quantity" helper.

- `LIMITED`: quantity is the exact number of copies that will ever exist. Total supply is their sum. Copies get serial numbers (#12/100).
- `UNLIMITED`: quantity is a relative drop weight. No supply cap.

Once a collection is live, card art, quantities and supply type are locked. Artists may edit descriptions, change prices, pause, or retire. They may never dilute a limited supply. A new run is a new "series".

### Artist upload at scale
Bulk upload with CSV/JSON metadata, resumable direct-to-Storage uploads, background thumbnailing, per-row validation errors, autosave, and a **pack simulator** that shows expected packs to complete, odds and revenue before publishing. Strip EXIF. Public previews are resized and watermarked; full resolution is served to owners by short-lived signed URL.

## 5. Packs, supply and odds

Pack sources: `FREE_DAILY`, `SUBSCRIPTION`, `PAID`, `REWARD` (quests, events), `PROMO` (codes).

The artist sets, per source, whether it is allowed and its size: fixed (1 to 10) or a range such as 3-4. Example: free packs hold 2, paid hold 3-4. Paid price, currencies, bundle discounts (buy 5, 10), per-user purchase limits and optional rarity guarantees are configurable.

### Limited supply modes
**A. Shared pool (default).** All copies sit in one pool and packs draw without replacement until it is empty, so every card is eventually distributed. Pack sizes may differ by source, so show "copies left" and an *estimated* range of packs left. If fewer copies remain than a paid pack's minimum, stop selling paid packs; the remainder goes out through other pack sources, or as a clearly labelled, lower-priced final pack.

**B. Fixed pack count.** One pack size across all sources; pack count is known up front. For `total / size` with a remainder the artist picks:
- `DISTRIBUTE` (default): `floor(total/size)` packs, with `total mod size` packs holding one extra. 1000 copies at 3 = 333 packs, one of which holds 4.
- `SHORT_LAST`: 333 packs of 3 plus 1 pack of 1.
- `PAD`: add 2 common copies, giving 334 packs of 3 (supply becomes 1002, shown before publishing).
If `total < size`, reject.

Artists cap the share of a limited supply that free and reward packs may consume (default 20%), or disable them.

### When contents are decided
- Paid and subscription-token redemptions: roll and reserve copies atomically when payment confirms or the token is spent. Store sealed; never send contents to the client until opened.
- Free packs: roll at claim.
- Use one Postgres function that locks the collection pool row, draws, assigns serials and decrements. Supply can never go negative, even with thousands of concurrent buyers.

### Odds
For each card draw: `weight(card) = base(card) × (1 + luck)^tierStep(card)` where `base` is remaining copies (limited) or artist weight (unlimited), and `tierStep` is 0 for common, 1 for uncommon, and so on.

`luck = min(cap, sourceBonus + subscriberBonus + levelBonus + eventBonus)`

Seed values (all configurable): paid 0.05, subscriber 0.03, XP level up to 0.03, cap 0.12. Free is 0. Show the user their own effective per-tier odds. Luck never changes total limited supply.

### Collector protection
- **Pity timer:** guaranteed epic or better after N packs of a collection without one (configurable, if supply remains).
- **Completion help (unlimited):** after N packs with no new card, guarantee a new one.
- Duplicates stack as a quantity in the UI but remain individual copies in the database.
- In `UNLIMITED`, once a user has completed the set, block further free and paid packs for it by default (admin/artist toggle). Warn when unopened packs exceed what could still be useful.

### Provably fair
Commit-reveal: publish `SHA-256(serverSeed)` in advance; combine serverSeed (HMAC-SHA256) with a user-editable client seed and nonce; use rejection sampling, never `Math.random`. Reveal seeds on rotation. Log the pool snapshot and odds-config version for each open, and ship a public verification page.

## 6. Free packs and subscriptions

- Every eligible user gets **2 free packs per day** (configurable), usable on any collection that allows them. Reset at 00:00 UTC with a visible countdown. No rollover by default.
- Grant lazily on first request with a unique key `(user_id, utc_day, source)`; do not loop over all users in a cron.
- Subscriptions are monthly tiers (admin-defined, e.g. +3 / +6 / +12 daily packs), adding to the free 2, with luck bonus and cosmetic perks. Support upgrade, downgrade, cancel in one place, grace period and dunning.
- Entitlements come only from verified payment webhooks.

## 7. Money and fees

Store fiat in integer minor units and crypto in base units as `numeric(78,0)`. Double-entry ledger for all money.

Defaults, configurable globally and per artist, snapshotted onto each sale:
- Paid packs: artist 80%, platform 20% of net after processor fees and tax.
- Subscriptions: 30% of each subscriber's net fee goes to artists, split only by that subscriber's own subscription-pack opens that month (user-centric, so bot accounts cannot drain a shared pool). Unused share goes to the platform.
- Secondary sales: artist royalty 0-10% (default 5%), platform fee 2.5%.
- Free packs pay nothing.

**Fiat:** `PaymentProvider` interface, first adapter Stripe (Checkout, Billing, Connect for artist KYC and payouts, Tax). Verify webhook signatures; deduplicate event IDs.

Important: processors restrict this business model. Stripe's published list requires approval for first-party NFT sales, creator content platforms and game items, and prohibits secondary NFT sales and games of chance. So:
- Live card payments stay behind a flag until the processor approves the model in writing.
- Never process resale of on-chain items with fiat. Those settle in crypto only.
- Fiat resale of off-chain cards is a separate flag, off by default.

Refunds and chargebacks: cancel unopened packs and return copies to the pool; freeze copies from opened packs and flag the account. Hold artist payouts for 14 days (configurable).

**Crypto:** server issues a quote (amount, chain, asset, destination, memo/nonce, 10-minute expiry). Client signs; server verifies on chain (recipient, asset, amount, confirmations, unique tx hash) before granting. Prefer atomic splits to artist and platform in the same transaction. Handle underpayment, overpayment, late and duplicate payments.

## 8. On-chain support

Per collection the artist chooses: on chain or not; which chain; accepts crypto or not. These are independent. Off-chain collections need no wallet.

`ChainAdapter` interface: `verifyWalletSignature`, `buildPayment`, `verifyPayment`, `deployCollection`, `mint`, `getOwner`, `buildTransfer`, `buildAtomicTrade`, `watch`.

| Chain | Approach |
|---|---|
| Cardano (build first) | Mesh SDK + Blockfrost; CIP-30 wallets; CIP-8/30 signData login; CIP-68 or CIP-25 native assets; time-locked policy for limited sets; multi-output tx for fee splits; handle min-ADA; atomic multi-party tx for trades |
| Ethereum, Base, Polygon, Robinhood Chain | viem + wagmi; ERC-1155 (ERC-721 option); EIP-2981 royalties; SIWE; audited OpenZeppelin contracts |
| XRP Ledger | xrpl.js; XLS-20 NFTokens with TransferFee; NFTokenOffer trades; Xaman wallet |
| Later: Arbitrum, Optimism, BNB, Avalanche, Solana | new adapters or config |

Robinhood Chain is an EVM L2 using ETH for gas: mainnet chain ID 4663, testnet 46630; viem 2.55.0+ exports `robinhood` and `robinhoodTestnet`. Verify against official docs. Collectibles there need no relation to stock tokens; never integrate or imply them.

- **Lazy minting:** cards live off chain until the owner chooses "Withdraw to wallet" and sees the fee. Mark that copy `on_chain` and lock off-chain transfer. Support deposit back, driven by indexed ownership.
- Chain state wins for withdrawn copies. Handle reorgs, failed and stuck transactions; reconcile on a schedule.
- Limited on-chain collections enforce max supply in the contract or policy.
- Media and metadata pinned to IPFS with content hashes.
- Minting keys live in a KMS or isolated signer with spend limits, never in the repo or client. Separate keys per environment.
- No cross-chain trades. No bridging.
- Contracts need full tests and an external audit before mainnet.

## 9. Accounts and anti-bot

No system is bot-proof; make farming slow, costly and worthless.

- Required before any free pack: verified email, verified phone, minimum age gate, Turnstile.
- One verified phone per account. Store a keyed hash for uniqueness; block reuse for a cooling period after deletion. Reject VoIP and disposable numbers and disposable email domains.
- Protect OTP from SMS pumping: country allow-list, per number/IP/device limits, backoff, spend alerts.
- Rate limit every sensitive route by account, IP, subnet and device.
- Risk score from signup velocity, shared device or IP, automation signals, perfectly timed claims, and one-way card transfers between accounts (graph analysis). Responses: step-up challenge, hold, shadow-exclude from leaderboards, review queue. Never auto-ban permanently; provide appeals.
- **Make farmed packs worthless:** free-pack copies cannot be traded, sold or withdrawn for 7 days; accounts cannot trade for 72 hours; configurable caps on incoming trades; leaderboards ignore flagged accounts.
- Referral rewards pay out only after the invitee is active for several days.
- Passkeys offered; sessions listed and revocable; step-up auth for payouts, wallet changes, withdrawals and high-value trades.

## 10. Trading, market and social

- View any public collection (privacy settings: public, followers, private), filter by "they have, I need" and "I have, they need".
- Offer builder: one or many of my copies for one or many of theirs. States: `pending → accepted | declined | countered | cancelled | expired`.
- **Nothing moves unless both parties explicitly accept the exact same version.** Any edit creates a new version needing fresh acceptance.
- Execute atomically; re-check ownership and locks at acceptance; void conflicting offers.
- **Want listings:** "I offer card X for: a specific card / any legendary / any card from collection Y / any epic from collection Y", with quantities. Matching responses become offers the lister must still accept.
- Trade matcher suggests mutually beneficial swaps. Wishlist alerts.
- Sales (flagged, see section 7): fixed price and offers; later auctions with anti-sniping.
- Show recent trade/sale history per card. Warn on lopsided trades and last-copy trades.
- Direct messages and per-trade threads with realtime updates, typing and read state, block, report, mute, link warnings, scam-phrase detection (seed phrase requests). Non-friends go to a request inbox.
- Follow users and artists, activity feed, reactions, comments on showcases, optional clubs.

## 11. Dashboards

**Collector:** collections with progress bars and missing cards (silhouettes), binder view, duplicates, unopened packs, daily/weekly tasks, offers, wishlist, achievements, XP, wallets, purchase history, subscription.

**Artist:** create/manage collections, simulator, scheduling; stats (collectors, packs opened by source, legendaries found, completions, supply burn, revenue, payouts); announcements to collectors; promo codes; webhooks and integrations; chain deploy status.

**Admin:** review queue, users and risk, reports, fees, odds, tiers, quests, achievements, feature flags, regional rules, ledger explorer, job and webhook health, kill switches (sales, trading, claims, withdrawals).

### Collection page stats
Collectors, packs opened, legendaries found (and remaining, if limited), completion count, first completer, supply left, "Almost gone" badge below a configurable threshold, "Sold out". Artists choose whether to show exact remaining counts. Update via Realtime.

## 12. XP, quests, achievements

One data-driven engine. Domain events (`pack.opened`, `card.obtained`, `set.completed`, `trade.completed`, `discord.joined`, `share.clicked`, `login.daily`, ...) feed rules stored in the database:

```json
{ "key": "pack_opener", "event": "pack.opened", "filter": {}, "agg": "count",
  "tiers": [{"at":1,"xp":10},{"at":10,"xp":50},{"at":100,"xp":300},{"at":1000,"xp":2000}] }
```

Admins create, schedule, retire and backfill rules in a UI. Filters support collection, rarity, source and time window. Rewards: XP, badge, title, frame, reward pack. XP is an append-only ledger, idempotent per (user, rule, tier, period), never purchasable or transferable.

Seed at least 60 achievements with Bronze/Silver/Gold/Platinum levels across: packs opened, sets completed (1, 5, 10, 25, 100), unique and total cards, legendaries, trades, helping others finish, streaks, social, early adopter, artist milestones, hidden surprises.

- **Daily tasks** (3 random, one reroll), **weekly tasks** (larger), one-off **quests** (join Discord or Telegram, follow on X, share a pull, finish profile, invite a friend), and seasonal chains.
- Verify via provider APIs where possible (Discord OAuth guild membership, Telegram bot). Where a share cannot be verified, give small, capped XP.
- No quest may require spending money to keep a streak.
- Levels follow a configurable curve and unlock cosmetics and the small level luck bonus.

## 13. Leaderboards

Most sets completed; first to complete each collection (permanent "First!" badge and ordered completion numbers); most unique cards; most total cards; XP; legendaries; trades; artist boards. Filters: all-time, season, month, week; global, friends, per collection. Record completion the first time a user owns every card at once, never revoke it, and show "currently complete" separately. Only unlocked, unflagged activity counts. Users may opt out.

## 14. Public API and OAuth2

- Versioned REST under `/api/v1`, OpenAPI docs, TypeScript client, sandbox environment, cursor pagination, ETags, problem+json errors, `Idempotency-Key` on writes, rate-limit headers.
- OAuth 2.1: authorization code with PKCE (S256), refresh token rotation with reuse detection, client credentials for server-to-server, exact redirect URI match, revocation, discovery metadata, consent screen, "Connected apps" page.
- Scopes: `profile:read`, `collections:read`, `collections:write`, `inventory:read`, `trades:read`, `trades:write`, `stats:read`, `webhooks:manage`, `messages:read`. No third-party scope may buy, withdraw or accept a trade; those require the user in the first-party app.
- Check scope **and** object ownership on every request.
- Developer portal: register apps, rotate secrets, usage and logs.

## 15. Webhooks, integrations, sharing

Events: `pack.opened`, `card.pulled` (filter by rarity), `set.completed`, `collection.published`, `collection.low_supply`, `collection.sold_out`, `trade.completed`, `sale.completed`, `achievement.unlocked`.

- Artists subscribe for their own collections; users for their own activity. Events about another user include identity only if that user's privacy settings allow it.
- Signed (HMAC-SHA256, timestamp, event ID), retried with backoff, dead-lettered, auto-disabled after repeated failure, delivery log with replay and test button.
- SSRF protection: HTTPS only, block private and metadata IP ranges after DNS resolution, no redirects, timeouts.
- Native templates: **Discord** (incoming webhook with rich embed; optional bot with `/collection stats`) and **Telegram** (bot added to a group or channel, verified by link code). Per-destination filters, message templates, batching and throttling so large drops do not spam.
- Escape all user text; disable mass mentions.
- **Sharing:** generated share images (OG) and pages for pulls, completions and profiles; Web Share API (covers Instagram via the share sheet), X and Facebook share links, download image/video for stories, copy link. Auto-posting to a user's social account is opt-in per platform and only where its API and terms allow. Never post without consent.

## 16. UX

- Design at 360px first; scale to tablet and desktop. Bottom tab bar on mobile (Home, Explore, Packs, Trade, Me), sidebar on desktop.
- The pack opening is the centerpiece: swipe to tear, card flips, rarity glow, particles and optional sound and haptics for epic+, "NEW" and duplicate counters, open-all and skip. Animation never changes the result.
- Virtualized grids for 10k cards, responsive image formats, offline browsing of own binder, web push (opt-in), dark and light themes.
- WCAG 2.2 AA, keyboard support, reduced motion, i18n-ready (English first), local time and currency display.
- Original visual identity: playful gallery-meets-arcade, art first.

## 17. Extra features (flagged; after core)

Duplicate **crafting** (burn N duplicates for a reward pack or higher-tier roll, supply-safe), set milestone rewards at 25/50/75/100%, completion-only bonus card, profile showcase shelf, timed drops with countdown and fair queue, seasonal events, gifting (same locks as trades), artist follower notifications, collector referral for artists.

## 18. Security, privacy, legal

- Threat model in `docs/SECURITY.md` (OWASP ASVS and API Top 10).
- Zod validation at every boundary, CSP, CSRF protection, secure cookies, secrets only in environment variables, dependency and secret scanning, least-privilege DB roles, encrypted tokens, backups with tested restore.
- Uploads: verify real file type, size and dimension limits, re-encode, malware scan, no raw SVG, moderation scan and manual review for new artists. Artists attest they own the rights; provide takedown and counter-notice flow.
- Privacy: collect the minimum, export and delete account, cookie consent, no phone numbers in application logs. Necessary provider-operated delivery records may include phone numbers.
- **Paid random packs with tradable items can be regulated as gambling or loot boxes.** Build a regional rules engine controlling, per country and age: paid packs, paid luck bonus, resale, crypto, streaks. Defaults: paid features 18+ only; paid packs off in Belgium, the Netherlands and Brazil until legal review (Brazil also needs real age assurance); published odds everywhere; a user switch to disable paid packs and streak mechanics (both in the EU's proposed Digital Fairness Act); spending limits and self-exclusion.
- Sanctions screening for payouts and wallets; tax reporting through the payment provider.
- Ship placeholder Terms, Privacy, Refund, Creator Agreement and Content Policy pages clearly marked "needs legal review". Never describe cards as investments.

## 19. Data model (starting point)

`users, profiles, roles, wallets, devices, risk_signals, oauth_*, artists, collections, cards, rarity_tiers, supply_pools, pack_products, pack_entitlements, packs, pack_openings, seed_commitments, card_copies, completions, orders, payments, subscriptions, ledger_entries, payouts, trades, trade_versions, trade_items, want_listings, listings, conversations, messages, follows, notifications, rules, rule_progress, xp_ledger, leaderboard_snapshots, webhook_endpoints, deliveries, outbox, feature_flags, config_versions, audit_log, reports`

`card_copies`: card, serial, owner, state (`sealed|held|locked|on_chain|burned|frozen`), source, tradable_at, chain token reference, with constraints making double ownership impossible. Use a transactional outbox so events and webhooks are never lost or sent for rolled-back changes.

## 20. Phases

0. **Foundation:** monorepo, CI, Supabase local, migrations, auth with email/phone, design system, deploy preview, README.
1. **Core loop:** artist upload, rarity, unlimited and limited sets, free daily packs, provably fair engine, opening animation, binder, collection stats. Anti-bot basics.
2. **Social:** trades, want listings, messaging, profiles, XP, achievements, tasks, leaderboards, admin console.
3. **Money:** sandbox payments, paid packs, subscriptions, ledger, artist payouts, regional rules.
4. **Platform:** OAuth provider, public API, developer portal, webhooks, Discord, Telegram, sharing.
5. **Chain:** Cardano preprod, then Base Sepolia and Robinhood testnet, then the other chains; withdraw/deposit; crypto payments.
6. **Hardening:** load tests, security review, accessibility audit, extras, mainnet readiness checklist.

API conventions, rate limiting and the event outbox start in Phase 0, not Phase 4.

## 21. Required tests

- Property tests: no pool ever over-allocates; a fully drained limited set yields exactly its defined copies; remainder modes are correct (1000/3, total < size, size 1, size 10).
- Concurrency: 1,000 parallel claims on the last 10 copies.
- Statistical tests that observed odds match published odds, including luck and pity.
- Double-submit and replayed webhook tests for payments, claims, trades and XP.
- Trade races (same copy in two accepted offers must fail one).
- Ledger always balances.
- Authorization tests for every route and scope, including other users' object IDs.
- Playwright on mobile and desktop for signup → free pack → trade → completion.

Define done per phase: tests pass, preview deployment works, `.env.example` and docs updated, no secrets committed.

**Start now with Phase 0.** First reply with a short plan, the folder tree, the Phase 0 database schema, the accounts and keys I must create, and any conflicts you see in this spec. Then implement.
