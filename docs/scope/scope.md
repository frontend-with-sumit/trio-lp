# Scope: Loyalty Program

**Workflow:** Beta <!-- no project default was recorded yet; assumed Beta (a real tool for real customers and a real reward, but single shop, low traffic) — revisit if this should be Prototype or GA instead -->

## At a glance

| Feature | Status | Spec |
|---|---|---|
| Loyalty stamp program | in-progress | [0001](../specs/0001-qr-nfc-loyalty-stamp-program/index.md) |

## Features

### Loyalty stamp program

**Intent**: A QR/NFC tag based stamp card for The Trio Joint: a customer collects a stamp per order, 10 stamps in a calendar month unlocks a free meal (up to ₹200), redeemed in person with a one-time code, with Google review and Instagram prompts on unlock.

**Done when**: A customer can tap or scan their tag and see live stamp progress with no login; staff can log in, register tags in batches, add stamps, generate and redeem reward codes, and deactivate or replace a tag, all matching spec 0001's acceptance criteria.

- [x] Design it (spec): [0001](../specs/0001-qr-nfc-loyalty-stamp-program/index.md)
- [ ] Build it: `/develop loyalty stamp program` (code in `app/`, `components/`, `lib/`, `migrations/`; Foundation still owes Neon and Vercel provisioning)
  - [ ] Foundation: scaffold, database schema, staff PIN auth with Postgres backed rate limiting (covers AC-12)
  - [x] Tag lifecycle: batch-generate blank tokens, claim a token for a customer, the universal customer/staff page (covers AC-1, AC-2, AC-3, AC-4)
  - [x] Stamping & rewards: add-stamp transaction, reward unlock + show-code, staff redemption (covers AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-14)
  - [x] Polish: review/Instagram prompts, deactivate + replace tag, apply the visual direction (covers AC-11, AC-13)
- [ ] Verify it: `/check verify loyalty stamp program`
- [ ] Test it: `/test loyalty stamp program`
