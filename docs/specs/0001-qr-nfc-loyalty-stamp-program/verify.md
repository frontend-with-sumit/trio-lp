# Verify: Loyalty stamp program · spec 0001 · updated 2026-12-17
_Steps derived from spec 0001 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [ ] Open a claimed tag's `/c/<id>` in a private window → "N of 10 stamps this month", no staff controls → AC-1
- [ ] Open a revoked tag's URL → "This card is no longer active", no stamp or code buttons → AC-2
- [ ] Sign in at `/staff`, then open the same `/c/<id>` → staff action panel instead of the customer view → AC-3
- [ ] On `/staff`, generate 3 blank tags → 3 QR codes with URLs; open one while signed in → claim form; submit → card shows the name → AC-4
- [ ] Tap "Add stamp" → "Add stamp for <name>?" appears; "No" records nothing; "Yes" records one; double tap on Yes records one → AC-5
- [ ] With a reward pending, the staff "Add stamp" button is disabled and says to redeem first → AC-6
- [ ] Add the 10th stamp → card shows "Free meal unlocked", count display is full → AC-7
- [ ] Customer taps "Show my code" → 6 digit code with a live countdown that matches the server (change the phone clock by 1 hour, countdown unchanged) → AC-8
- [ ] Staff enters the code on the same card → "Redeemed", card returns to 0 stamps → AC-9
- [ ] Enter a wrong code → clear error; let a code expire past 2 minutes, enter it → "expired" message; request a new code → still one reward → AC-10
- [ ] While reward pending and for the rest of the redeemed month, review and Instagram cards show; next month they do not → AC-11
- [ ] Change the PIN on `/staff` from device A; device B's next staff action is refused and it falls back to the customer view → AC-12
- [ ] Deactivate a tag, then "Issue replacement tag" → new QR; the new tag shows the same name and stamp count; the old shows inactive → AC-13

## Commands
- [ ] `node --env-file=.env.local scripts/smoke.mjs` (dev server running) → "ALL PASSED" (53 checks: 401s, races at 9 stamps, idempotency, codes, grace, rotation, rate limits) → AC-2, AC-4 to AC-14
- [ ] Set the machine clock or `UPDATE stamp SET month_key = ...` across a month boundary → count resets with no job → AC-14
- [ ] `npm run build && npm run lint && npx tsc --noEmit` → clean → all
- [ ] `psql "$DATABASE_URL" -c '\di'` → partial unique indexes `tag_token_one_active_per_customer` and `redemption_one_pending_per_customer` exist → AC-7, AC-13

## Value sourcing
- [ ] Count shown = stamps with `redemption_id IS NULL` and `month_key` = current Kolkata month; stamp at 23:59 IST on the last day counts to that month, next stamp after midnight starts at 1 → AC-14
- [ ] `seconds_remaining` comes from the server; poll `/api/tokens/<id>` twice 10s apart → values differ by about 10 → AC-8
- [ ] Linked stamps on unlock are the 10 newest unlinked rows → `SELECT count(*) FROM stamp WHERE redemption_id = <id>` is 10 → AC-7
- [ ] Tag URL = `APP_BASE_URL` + `/c/` + id; change `APP_BASE_URL`, generate a batch, URLs follow → AC-4
- [ ] Review link and Instagram handle come from `GOOGLE_REVIEW_URL` and `INSTAGRAM_HANDLE` → AC-11
- [ ] Session valid only while cookie `exp` is in the future and `pin_version` matches the database → AC-12

## Acceptance-criteria coverage
- AC-1 … UI step 1 · AC-2 … UI step 2, smoke · AC-3 … UI step 3 · AC-4 … UI step 4 · AC-5 … UI step 5, smoke · AC-6 … UI step 6 · AC-7 … UI step 7, smoke · AC-8 … UI step 8 · AC-9 … UI step 9 · AC-10 … UI step 10 · AC-11 … UI step 11 · AC-12 … UI step 12, smoke · AC-13 … UI step 13 · AC-14 … value sourcing + command
