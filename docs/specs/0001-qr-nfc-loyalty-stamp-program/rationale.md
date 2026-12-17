# Rationale: 0001 QR/NFC loyalty stamp program

## Context

The Trio Joint (a shop in Sonipat) wants a loyalty program where a customer collects a stamp each order and gets a free meal (up to ₹200) after 10 stamps in a calendar month. The business explicitly does not want customers to install an app or create an account; identity should come from a physical token (an NFC keychain, with a QR code as backup) that a customer simply has. Staff need a fast, low friction way to recognize a customer and log a stamp during service, without a slow or error prone lookup process. This is a brand new project: no existing codebase, no `AGENTS.md`, no prior specs.

Several forces shaped the design:
- **Zero install, both sides.** The business ruled out any native app for customers up front; staff should also work from a browser, not an installed app, to keep deployment and updates simple for a single small shop.
- **Device uncertainty for staff.** The shop was not certain whether the counter device would be Android or iPhone. Web NFC (tap to read a tag directly from a web page) only exists in Chrome on Android; there is no equivalent in Safari on iPhone. Any design that depended on NFC tap working everywhere would break for an iPhone counter device.
- **Single shop, low traffic, low budget.** One location, a handful of staff, no need for enterprise scale infrastructure; the right technology choices favor low operational cost and low complexity over headroom this business will not use.
- **Minimal personal data.** No requirement to collect phone numbers, emails, or any identity document; the business was content with an optional name/phone used only for the shop's own reference.
- **Already available tooling.** This environment has first class support for deploying to Vercel and provisioning a Neon Postgres database, which should be preferred over introducing an unrelated hosting/database combination unless there is a specific reason not to.

## Options considered

### Option 1: Next.js on Vercel + Neon Postgres, a single universal page per tag

A single Next.js app serves one page per physical tag, `/c/[tokenId]`, deployed to Vercel with a Neon Postgres database (provisioned through the Vercel integration). Both a customer tapping their own tag and staff tapping a customer's tag land on that same URL: a modern phone's operating system (Android or iPhone) opens an NFC tag's stored URL natively, no app or browser API required, and the printed QR code opens the identical URL for any camera. Which view renders, the read only customer progress view or the staff action panel, is decided purely by whether the requesting browser carries a valid staff session cookie, verified server side.

**Pros**:
- No app install for anyone, and no platform split either: tapping or scanning gets everyone, customer or staff, Android or iPhone, to the exact same page.
- Vercel + Neon is the best supported, lowest friction path for a small full stack app as of today, and both are already available as connectors in this environment.
- One codebase, one deploy, easy for a non technical shop owner to reason about and for a future developer to pick up.

**Cons**:
- Because access to the staff panel is gated purely by a logged in browser (not by a separate scan step), a staff phone left unlocked and signed in can act on any tag it's pointed at, the same exposure a physical point of sale terminal already has.

### Option 2: SvelteKit on Vercel + Neon Postgres

Same architecture, built in SvelteKit instead of Next.js.

**Pros**:
- Smaller client bundle, generally faster perceived load on a budget Android phone at the counter.

**Cons**:
- A much smaller ecosystem and far fewer current examples/answers for this exact shape of app (two page types, Web NFC, PIN auth) than Next.js has; a real cost for a project likely to be extended or handed off later with no specialist Svelte developer on hand.

### Option 3: A native Android (or Flutter) app with its own backend

Staff and/or customers install a dedicated app instead of using a browser.

**Pros**:
- Full native NFC access (not limited to NDEF/Web NFC), works offline, no browser permission prompts.

**Cons**:
- Directly contradicts the "no install, just scan" requirement for customers, and still requires at least a staff side install; adds app store distribution and review overhead and a second codebase (native plus backend) for a single small shop, a cost with no matching benefit here.

## Rationale

The "no app install" requirement is the single strongest force in this design: it rules out Option 3 (a native app) regardless of its technical merits, because it fails the business's explicit constraint for both customers and, ideally, staff. Between the two web options, Option 2 (SvelteKit) offers a real but small benefit (bundle size, perceived load speed) that does not matter at this traffic scale (one shop, a handful of orders a day), while its cost is real and ongoing: far fewer current examples, community answers, and AI/developer familiarity for this exact shape of app (two distinct page types, Web NFC, a hand rolled PIN session) than the Next.js ecosystem has. For a small project likely to be maintained casually or handed to another developer later, that gap matters more than bundle size.

Choosing Next.js on Vercel with Neon Postgres also aligns with tooling already available in this environment (the Vercel and Neon connectors), avoiding the operational cost of introducing and maintaining credentials for an unrelated hosting/database combination.

An earlier draft of this design assumed staff would need Chrome on Android and the Web NFC `NDEFReader` API to read a tag, with QR scanning only as an iPhone fallback. A cross check of the finished spec caught that this assumption was unnecessary: an NFC tag storing a URL as an NDEF record opens natively in the phone's own browser on a tap, on Android and on iPhone alike (iOS has supported background NFC tag reading since iOS 11), with no web page code involved at all. Web NFC (`NDEFReader`) is only needed for the one genuinely programmatic step in this whole system, writing a fresh URL onto a blank physical tag, which happens through the separate NFC Tools app, not through this web app's own code. Recognising this collapsed "staff scans a QR" and "staff taps an NFC tag" and "a customer taps their own tag" into one fact: every one of them just opens `/c/[tokenId]` in whatever browser is on hand, and the only thing that decides what that browser sees is whether it is signed in as staff. This removed the Android only staff device constraint entirely, at no cost.

## Web research (current as of 2026-12-17)

A capped research pass (5 searches) was run before presenting the stack options, to avoid recommending a stale default. Findings:

1. **Framework/hosting choice**: Next.js on Vercel remains the de facto low friction default for a small full stack React app with two distinct page types and a relational database, as of late 2026. Notable alternatives (SvelteKit, React Router v7/Remix, Astro) each fit a different shape of app better than this one; Astro in particular suits content-heavy static sites, not a two-page-type dynamic app like this.
2. **Web NFC / `NDEFReader`**: confirmed still Chrome-for-Android only, no app install needed, launched in Chrome 89. Requires HTTPS, a top level browsing context (not inside an iframe), and a user gesture (e.g. a button tap) to trigger the permission prompt. `NDEFReader` existing in the browser does not guarantee the device has NFC hardware. No Safari/iOS support exists or is planned; there is no cross-browser workaround.
3. **Writing NDEF URL records onto NTAG213/215 tags**: "NFC Tools" (by wakdev, Android) is the commonly used free app for both reading and writing NDEF records, and explicitly supports NTAG213/215. It has no true bulk/CSV "write many tags in one batch" feature for this tag family (a different app, "NFC.cool Tools", has bulk writing but targets NTAG424/ICODE, not 213/215). The practical workflow for dozens to low hundreds of customer tags is manual: tap the phone to each physical tag and write its specific URL one at a time via NFC Tools' "Write → URL record" feature.
4. **Staff PIN login approach**: for one shop with a single shared PIN, a hand rolled signed httpOnly cookie session (e.g. using `jose` to sign a session token, checked server side on each request) is a better fit than Auth.js/NextAuth, which is built for multi-provider/OAuth scenarios and adds configuration overhead with no matching benefit here. Next.js's own documentation demonstrates this exact lightweight pattern.
5. **Neon Postgres**: confirmed still active and well supported; Vercel's own "Vercel Postgres" product was retired in favor of a direct Neon Marketplace integration, so creating a Postgres database from the Vercel dashboard now provisions Neon directly with connection strings auto-configured. Neon was acquired into Databricks in 2025 (now also called "Lakebase Postgres") but continues to ship and support itself independently.

Overall research conclusion at the time: Next.js (App Router) on Vercel + Neon Postgres is a solid, low friction, low cost stack for this app, and writing physical tags will be a manual one-by-one process rather than a bulk operation.

## Cross check findings (applied)

An independent cross check of the finished spec, run on a different model, surfaced several load bearing gaps and one corrected assumption, all of which this spec now reflects:

- **The Web NFC/Android assumption was wrong** (see Rationale above): an NFC tag's stored URL opens via the phone's own OS on any modern phone, Android or iPhone, with no Web NFC or app needed to open it; Web NFC is only relevant to the one-time act of writing a tag, done through the separate NFC Tools app.
- **Linking stamps to a reward had to happen at unlock, not at redemption**: the original draft linked the 10 qualifying stamps when staff redeemed the code, which left it undefined which stamps count if the redemption happens in a later calendar month than the unlock. The spec now links the 10 stamps to the new Redemption in the same transaction as the triggering 10th stamp.
- **The code was being generated too early**: generating the 15 minute code at the moment of unlock meant it was usually expired by the customer's next visit. The spec now creates the pending reward with no code, and generates one only on request (a merged "show code" action, used both to first obtain it and to replace an expired one).
- **Tags are pre-printed, but registration assumed otherwise**: the original draft had a customer "registering" at the moment a tag's id was created, which does not fit printing/writing tags ahead of time. The spec now separates a `TagToken` (the id on the physical tag, generated in a batch ahead of time) from the `Customer` it is later claimed for, and a replacement tag preserves the customer's full history instead of starting over.
- **Concurrency and idempotency were unaddressed**: a double tap, a network retry, or two devices stamping the same customer at once could have produced a duplicate stamp or two simultaneous unlocks. The spec now requires the add-stamp action to run as one locked transaction keyed by a client supplied request id.
- **Rate limiting and PIN rotation needed a concrete, serverless-safe mechanism**: an in-memory counter does not survive on Vercel's serverless functions. The spec now uses a small Postgres `Attempt` table, and a `pin_version` counter so that rotating the shared PIN invalidates every existing staff session at once.
- **Auth should not rely on routing/middleware alone**: citing a real Next.js middleware auth bypass vulnerability class (CVE-2025-29927), the spec now requires every staff API handler to verify the session itself, not just the page level routing in front of it.
