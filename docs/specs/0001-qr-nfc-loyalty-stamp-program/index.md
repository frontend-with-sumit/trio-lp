# 0001. QR/NFC loyalty stamp program

**Date**: 2026-12-17
**Status**: In Progress

## Summary

This spec designs a web app for The Trio Joint's shop loyalty program. Each customer gets a branded NFC keychain (also printed with a matching QR code) that opens their own stamp card page, no login needed. Staff log in with a shared PIN; the very same page shows a staff action panel instead when opened on a logged in staff device. Ten stamps in a calendar month unlock a free meal (up to ₹200), redeemed in person with a one-time code generated on request. The app is built on Next.js, hosted on Vercel, with a Neon Postgres database.

## Requirements

**User stories**:
- As a customer, I want to tap or scan my keychain and see my stamp progress, so I know how close I am to a free meal.
- As a customer who has unlocked a reward, I want to pull up a code to show staff and see prompts to review the shop or follow its Instagram, so redeeming feels rewarding and the shop gets visibility.
- As shop staff, I want to log in once with a shared PIN, tap or scan any customer's tag, and add a stamp in two taps, so the counter workflow stays fast during service.
- As shop staff, I want to prepare a batch of blank tags ahead of time, claim one for a new customer when I hand it over, redeem a reward with a code, and replace a lost tag without losing that customer's history, so I can run the whole program from one screen.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):
- **AC-1**: Opening an active tag's URL with no staff session shows that customer's current calendar month stamp count out of 10 (or the reward-ready state), with no login required.
- **AC-2**: Opening an inactive (revoked) tag's URL shows "this card is no longer active" and blocks every stamp, show-code, or redemption action against it.
- **AC-3**: The exact same URL, opened on a device carrying a valid staff session cookie, shows the staff action panel instead of the read only customer view. There is no separate "staff scan" mechanism: tapping the tag (every modern phone, Android or iPhone, opens an NFC URL tag natively, no app or special API needed) or scanning the printed QR code (any camera) both just open this one URL; which view renders depends only on whether that browser is logged in as staff.
- **AC-4**: A logged in staff member can pre-generate a batch of blank (unclaimed) tag tokens for writing onto physical tags ahead of time, and separately claim an unclaimed token for a new customer (optional name/phone) at the moment it is actually handed over.
- **AC-5**: Adding a stamp always requires an explicit staff confirm step ("Add stamp for [name]? Yes / No"); a stamp is only recorded on confirm, and a duplicate submission of the same confirmed action (a retry, a double tap) never produces a second stamp.
- **AC-6**: Adding a stamp is refused, with a clear message, if the tag is inactive or the customer already has a pending unredeemed reward; otherwise it is recorded and counted toward the current calendar month total.
- **AC-7**: The moment a customer's 10th countable stamp in a month is recorded, those exact 10 stamps are immediately linked, in the same transaction, to a newly created pending reward (a Redemption with no code yet). This single act is what unlocks the reward and, via AC-6, is what pauses further stamping until it is redeemed, regardless of which calendar month the redemption later happens in.
- **AC-8**: While a reward is pending, staff or the customer can request its code; a 6 digit numeric code is generated (or the still valid one is returned unchanged) with a 15 minute validity, shown with a live, server computed countdown, never relying on the viewer's own device clock.
- **AC-9**: A logged in staff member redeems a reward by entering the code shown on the customer's open page; a correct code within its validity window (plus a short grace period) marks the reward redeemed, after which the customer's count is implicitly back to 0 and a new cycle can begin.
- **AC-10**: An expired or incorrect code is rejected with a clear message; requesting a new code (the same action as AC-8) replaces the code on the same pending reward, never creating a second one.
- **AC-11**: While a reward is pending, and again until the end of the calendar month in which it was redeemed, the customer's page shows a Google review link and the shop's Instagram handle as simple prompt cards.
- **AC-12**: A staff PIN login session lasts 12 hours via a signed, httpOnly session cookie. Changing the shared PIN immediately invalidates every existing session. Every `/api/staff/*` route independently verifies the session itself (not only via page routing/middleware) and rejects an invalid or missing one with 401.
- **AC-13**: A logged in staff member can deactivate a customer's current tag (triggering AC-2) and, separately, issue a replacement tag for that same customer, which keeps all of their stamp and redemption history intact.
- **AC-14**: "Calendar month" is always computed in the shop's local time (Asia/Kolkata); a stamp given in the last minute of a month counts for that month, and the very next stamp in a new month starts a fresh count with no scheduled job required.

## Decision

**Chosen option**: Next.js on Vercel + Neon Postgres, a single universal customer/staff page keyed by a tag token (see rationale.md for the options weighed)

Build the whole program as one Next.js app on Vercel with a Neon Postgres database. One URL per physical tag (`/c/[tokenId]`) serves both audiences: the public read only view for anyone, the staff action panel for a browser carrying a valid staff session. Staff use a hand rolled PIN plus signed cookie session (see Feature design for why over a full auth library).

## Rationale

Reasoning and options considered: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Entity | Field | Type | Notes |
|---|---|---|---|
| Customer | id | uuid, PK | |
| | display_name | text, nullable | optional, set when a token is claimed |
| | phone | text, nullable | optional, for the shop's own records only |
| | created_at | timestamptz | |
| TagToken | id | uuid, PK | the id embedded in the physical tag's URL (`/c/[id]`); a token, not the customer |
| | customer_id | uuid, FK → Customer, nullable | null = unclaimed (pre-generated, blank) |
| | is_active | boolean, default true | false once revoked (deactivated or replaced) |
| | issued_at | timestamptz | when the token row was generated |
| | claimed_at | timestamptz, nullable | when bound to a customer |
| | revoked_at | timestamptz, nullable | when deactivated or replaced |
| Stamp | id | uuid, PK | |
| | customer_id | uuid, FK → Customer, not null | |
| | created_at | timestamptz | |
| | month_key | text, not null | `YYYY-MM`, computed from created_at in Asia/Kolkata at insert time |
| | redemption_id | uuid, FK → Redemption, nullable | set atomically the moment the 10th stamp unlocks a reward (AC-7), not at redeem time |
| Redemption | id | uuid, PK | created the moment a reward unlocks (AC-7) |
| | customer_id | uuid, FK → Customer, not null | |
| | code | text, nullable | 6 digit numeric; null until first requested (AC-8) |
| | code_expires_at | timestamptz, nullable | set when a code is (re)generated |
| | created_at | timestamptz | when the reward unlocked |
| | redeemed_at | timestamptz, nullable | null = still pending |
| Attempt | id | uuid, PK | Postgres backed rate limiting (serverless safe, no in-memory state) |
| | key | text, not null | e.g. `login:<ip>`, `show-code:<customer_id>` |
| | window_start | timestamptz, not null | |
| | count | integer, not null | |
| ShopSettings | id | integer, PK, fixed = 1 | single row |
| | pin_hash | text, not null | bcrypt hash of the current shared staff PIN |
| | pin_version | integer, not null | bumped on every PIN change; embedded in session cookies, invalidates old ones (AC-12) |

Relationships: Customer 1 to many TagToken (over time, via replacement); Customer 1 to many Stamp; Customer 1 to many Redemption; Redemption 1 to many Stamp (the 10 it unlocked with).

Constraints:
- At most one `Redemption` per customer with `redeemed_at IS NULL` (partial unique index on `customer_id`).
- At most one `TagToken` per customer that is both active and unrevoked (partial unique index on `customer_id` where `is_active AND revoked_at IS NULL`); a replacement always revokes the old token in the same transaction that claims/activates the new one.

**State transitions**:

Per customer, driven entirely by data, not a stored status field: *accumulating* (count < 10) → *reward pending* (10 stamps linked to an un-redeemed Redemption) → *redeemed* (that Redemption's `redeemed_at` is set, count implicitly 0 again). Per tag token, independently: *unclaimed* → *claimed/active* → *revoked* (deactivated or replaced); a revoked token always shows the AC-2 state regardless of its customer's reward state.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/c/[tokenId]` | GET | `tokenId` (path) | page: customer view (name, count/10, pending code/countdown, prompts) or staff panel, chosen by session | public (page adapts if staff session present) | 404 unknown token |
| `/api/tokens/[tokenId]` | GET | `tokenId` (path) | same data as JSON (used by the page to poll the code countdown) | public; staff-only fields included only if a valid session is independently verified server-side | 404, `inactive: true` if revoked |
| `/api/tokens/[tokenId]/show-code` | POST | `tokenId` (path) | code, `seconds_remaining` | public, rate limited (AC-8) | 410 inactive token, 409 no pending reward, 429 rate limited |
| `/api/staff/login` | POST | `pin` | sets session cookie (`role`, `pin_version`, `exp`) | public, rate limited | 401 invalid pin, 429 too many attempts |
| `/api/staff/logout` | POST | — | clears session cookie | staff session | — |
| `/api/staff/pin/rotate` | POST | `current_pin`, `new_pin` | ok, bumps `pin_version` | staff session | 401 wrong current pin |
| `/api/staff/tokens/batch` | POST | `count` | list of `{id, url, qr}` for printing | staff session | 401 |
| `/api/staff/tokens/[tokenId]/claim` | POST | `tokenId` (path), `display_name?`, `phone?` | new `customer_id` | staff session | 401, 409 already claimed or revoked |
| `/api/staff/customers/[customerId]` | GET | `customerId` (path) | full detail (phone, recent stamps/redemptions) | staff session | 401, 404 |
| `/api/staff/tokens/[tokenId]/stamp` | POST | `tokenId` (path), `confirmed: true`, `request_id` | new count, `just_unlocked: bool` | staff session | 401, 404, 410 inactive, 409 pending reward exists |
| `/api/staff/tokens/[tokenId]/redeem` | POST | `tokenId` (path), `code` | `redeemed_at` | staff session | 401, 404, 400 invalid/expired code, 409 no pending reward |
| `/api/staff/tokens/[tokenId]/deactivate` | POST | `tokenId` (path) | `is_active: false` | staff session | 401, 404 |
| `/api/staff/tokens/[tokenId]/replace` | POST | `tokenId` (path) | new `{id, url, qr}` bound to the same customer | staff session | 401, 404 |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| View customer page | current month stamp count | `COUNT(Stamp WHERE customer_id = X AND month_key = current_month_key AND redemption_id IS NULL)` |
| View customer page | "current month" | server clock converted to Asia/Kolkata, formatted `YYYY-MM` (AC-14) |
| Resolve any `/c/[tokenId]` request | which customer, and whether active | `TagToken` row for that id; `is_active` and `revoked_at` gate every other action (AC-2) |
| Resolve staff view vs customer view | which panel renders | server side check of the request's session cookie against `ShopSettings.pin_version` and the cookie's `exp`; never trusted from the client (AC-3, AC-12) |
| Add stamp | `month_key` stored on the new row | server clock converted to Asia/Kolkata at insert time |
| Add stamp | whether this is the 10th countable stamp | recount inside the same locked transaction as the insert, immediately after inserting |
| Reward unlock | which 10 stamps get linked | the 10 most recent `Stamp` rows for that customer with `redemption_id IS NULL`, set in the same transaction as the triggering insert (AC-7); resolves "which month" with no ambiguity, since linking happens at unlock, not at redeem time |
| Show code | the 6 digit code | `crypto.randomInt(0, 1_000_000)` zero padded, generated only if no still valid code exists on the pending `Redemption` |
| Show code | `code_expires_at` | `now() + 15 minutes` at generation time |
| Show code / any poll | `seconds_remaining` shown to the viewer | computed server side as `code_expires_at - now()`, never the viewer's own device clock |
| Register a token batch | each token's URL | `${APP_BASE_URL}/c/${new token id}` |
| Review / Instagram prompt | the links shown | `GOOGLE_REVIEW_URL`, `INSTAGRAM_HANDLE` config values (fixed, one shop) |
| Staff session | 12 hour expiry, and whether still valid | session cookie's signed `exp` and `pin_version` claims, set at login, checked against `ShopSettings.pin_version` on every `/api/staff/*` request |
| Rate limiting | whether a request is over its limit | `Attempt` table row for that action + identifier (IP for login, customer id for show-code), window checked and incremented per request |

**Key invariants**:
- A customer's live count is always `COUNT(Stamp WHERE customer_id, month_key = current, redemption_id IS NULL)`; this one formula implements the monthly reset and the post-redemption reset together, with nothing to keep in sync.
- "No pending reward" is an explicit, enforced precondition of adding a stamp (AC-6), not just an emergent effect of the count formula.
- Adding a stamp, recounting, and (if it crosses 10) creating and linking the Redemption all happen inside one locked transaction (the customer row locked for the duration), so two near simultaneous stamp requests can never both succeed past the 10 stamp boundary, and a retried request (same `request_id`) never inserts twice.
- At most one `Redemption` per customer with `redeemed_at IS NULL`; at most one active, unrevoked `TagToken` per customer.
- A stamp is recorded only after explicit staff confirmation (AC-5); there is no silent/automatic stamp path.
- A revoked `TagToken` accepts no action (AC-2), independent of its customer's reward state.
- Changing the shared PIN bumps `pin_version`, which instantly invalidates every previously issued session cookie.

**Security model**:
- The public customer view and its JSON endpoint are read only, scoped strictly to the token in the URL; identity is possession of that URL/tag, there is no customer login. No data beyond the optional display name and reward status is exposed.
- `show-code` is public (matching the possession model) but rate limited per customer via the `Attempt` table (serverless safe; no in-memory counters on Vercel).
- Every `/api/staff/*` route independently verifies the session cookie's signature, `exp`, and `pin_version` inside its own handler, not only via page level routing, since routing/middleware layers have had real auth bypass vulnerabilities in the past; the shared PIN itself is only ever stored as a bcrypt hash, compared in constant time, and the login endpoint is rate limited (5 attempts per 15 minutes per IP, plus a 20 per hour global cap, since all staff share one shop Wi-Fi IP) against brute forcing a short PIN.
- Input validation: `display_name` trimmed to 50 characters max; `phone` optional, a 10 digit Indian mobile pattern; `code` must match `^\d{6}$`; any token id path parameter is validated as a UUID before it reaches the database, so a malformed id returns 404 rather than a database error.
- No regulated data is involved (no payment details, no government IDs); the optional name/phone fields are the only personal data stored, kept to the minimum the shop asked for. A deactivated tag is never reactivated by design (AC-13): a lost or compromised tag is always replaced, never un-revoked.

**Configuration required**:
- `DATABASE_URL`: Neon Postgres connection string, using the pooled/TCP driver (not the stateless HTTP fetch driver), since stamp adding needs a real locked transaction
- `SESSION_SECRET`: signing key for the staff session cookie
- `INITIAL_PIN`: used once, by the first deploy's seed step, to set `ShopSettings.pin_hash`; rotate the real PIN afterward via `/api/staff/pin/rotate`
- `GOOGLE_REVIEW_URL`: the shop's Google review link
- `INSTAGRAM_HANDLE`: `thetriojoint`
- `APP_BASE_URL`: the deployed app's base URL, used to build every token's URL and QR code

**Critical test scenarios**:
- Happy path: a customer's 10th stamp links and unlocks a reward in the same transaction, staff request a code and redeem it, the count returns to 0, verifies **AC-7**, **AC-8**, **AC-9**.
- Concurrency: two near simultaneous "add stamp" requests for a customer sitting at 9 stamps produce exactly one stamp and one unlock, never two, verifies **AC-5**, **AC-7**.
- Failure case: a requested code is allowed to expire, then a new one is requested; it replaces the code on the same pending reward rather than creating a second one, verifies **AC-10**.
- Auth/permission: a request to any `/api/staff/*` route with no valid or a `pin_version` stale session is rejected with 401 regardless of how it reached the handler, verifies **AC-12**.
- Edge case: a deactivated token and every staff action against it are refused, while a replacement token issued for the same customer keeps their existing count and history, verifies **AC-2**, **AC-13**.

## Build plan

Built as a thin, end to end thread first (claim a token → view it → log a stamp), then thickened with the reward, redemption, and polish slices (no build approach was on record for this brand new project; defaulting to this end to end ordering).

1. Scaffold the Next.js app on Vercel, provision the Neon Postgres database (pooled/TCP driver), set the config values in Configuration required, and seed `ShopSettings` from `INITIAL_PIN` (foundation for all ACs)
2. [x] Write the migration for the confirmed data model (Customer, TagToken, Stamp, Redemption, Attempt, ShopSettings, with the partial unique indexes), satisfies **AC-1**, **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-12**, **AC-13**, **AC-14**
3. [x] Build staff PIN login/logout with Postgres backed rate limiting and `pin_version` aware sessions, verified inside every staff handler, satisfies **AC-12**
4. [x] Build "Generate a batch of blank tokens" and "Claim a token for a new customer", satisfies **AC-4**
5. [x] Build the universal `/c/[tokenId]` page: resolve the token, show the inactive state, and show either the customer progress view or the staff panel based on the verified session, satisfies **AC-1**, **AC-2**, **AC-3**
6. [x] Build "Add stamp" as one locked, idempotent transaction with the confirm dialog, the inactive/pending-reward guard, and the atomic link-at-10, satisfies **AC-5**, **AC-6**, **AC-7**
7. [x] Build "Show code" (customer and staff callable), server computed countdown, and in place regeneration, satisfies **AC-8**, **AC-10**
8. [x] Build staff redemption, including the short expiry grace period, satisfies **AC-9**
9. [x] Add the Google review and Instagram prompt cards, shown for the AC-11 window, satisfies **AC-11**
10. [x] Build "Deactivate" and "Replace tag", preserving the customer's history across a replacement, satisfies **AC-2**, **AC-13**
11. [x] Apply the visual direction from the provided screenshots (warm dashboard style for staff, clean membership card style for customers) across both views

## Consequences

**Positive**:
- No install for anyone; tapping any modern phone (Android or iPhone) on the tag, or scanning its printed QR, opens the exact same page for everyone.
- A lost or compromised tag no longer means losing a customer's history: replacing it keeps every stamp and redemption on record.
- The monthly reset, the post redemption reset, and the reward stacking pause are all one query and one transaction, with nothing to run on a schedule.
- Minimal personal data collected (an optional name/phone only); no payment or government ID data anywhere in the system.

**Negative / tradeoffs**:
- Identity is possession of the physical tag and, for staff, of a logged in device; a staff phone left unlocked and logged in can act on any customer's tag, same as a physical point-of-sale terminal would.
- Writing each physical tag is a manual, one at a time process with the NFC Tools app; there is no true bulk-write tool for NTAG213/215 today.
- One shared staff PIN gives no per person accountability for who added a stamp or redeemed a reward, and rotating it logs every staff device out at once.

**Neutral**:
- The shop will need to source NTAG213 or NTAG215 tags and a staff member comfortable with the NFC Tools Android app to write them.
- All date based resets rely on the server's Asia/Kolkata conversion; no cron job or scheduled task exists or is needed.
- Neon must be accessed through its pooled/TCP connection string, not its stateless HTTP driver, because the stamp adding flow needs a real locked transaction.

## Follow-up

- [ ] Order the branded NFC keychains (NTAG213 or NTAG215) and install the NFC Tools app (Android) for writing them; see rationale.md for the tag writing workflow
- [ ] Decide and lock in `APP_BASE_URL` (the deployed domain) before producing the first batch of tags, since it is baked into every token's URL
- [ ] No reactivation path exists for a deactivated tag by design; confirm this matches your intent before build, since the only recovery is issuing a replacement
- [ ] If the shop grows to multiple staff needing individual accountability, or opens a second branch, revisit the "one shared PIN" and "one shop" decisions made here

## References

**Practices & standards**:
- Possession based identity via an unguessable URL (no login), the same pattern as a shared document link
- Idempotent, confirm gated mutations guarded by a request id, for any action that should never silently double fire (basis: the stamp adding transaction design)
- Rate limiting and constant time comparison on a login endpoint against brute forcing a short PIN (basis: OWASP authentication guidance)
- Verifying auth inside every handler rather than relying solely on routing/middleware (basis: this design's cross check review, citing a real Next.js middleware auth bypass vulnerability class, CVE-2025-29927)

**Links** (web verified during this design's research):
- Web NFC on Chrome for Android (`NDEFReader`, used only for writing new tags from a web page, not for customers/staff opening an existing tag's URL): https://developer.chrome.com/docs/capabilities/nfc
- Vercel Postgres is now provisioned via the Neon Marketplace integration: https://vercel.com/marketplace/neon
- Next.js's own recommended pattern for a hand rolled, cookie based auth session: https://nextjs.org/docs/app/guides/authentication
- NFC Tools (Android), used to write NDEF URL records onto NTAG213/215 tags: https://play.google.com/store/apps/details?id=com.wakdev.wdnfc
