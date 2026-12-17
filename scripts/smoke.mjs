// End to end API check against a running dev server and its database.
// Usage: node --env-file=.env.local scripts/smoke.mjs [baseUrl]
import pg from "pg";
const B = process.argv[2] ?? "http://localhost:3001";
let cookie = "";
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
async function call(method, path, body, { auth = true } = {}) {
  const r = await fetch(B + path, {
    method,
    headers: { "content-type": "application/json", ...(auth && cookie ? { cookie } : {}) },
    body: body && method !== "GET" ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const sc = r.headers.get("set-cookie");
  if (sc && path.includes("login")) cookie = sc.split(";")[0];
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query("TRUNCATE attempt, stamp, redemption, tag_token, customer CASCADE");

// AC-12: no session -> 401 everywhere
for (const [m, p] of [["POST", "/api/staff/tokens/batch"], ["GET", "/api/staff/customers/" + crypto.randomUUID()],
  ["POST", `/api/staff/tokens/${crypto.randomUUID()}/stamp`], ["POST", `/api/staff/tokens/${crypto.randomUUID()}/redeem`],
  ["POST", "/api/staff/pin/rotate"], ["POST", "/api/staff/logout"]]) {
  ok((await call(m, p, {}, { auth: false })).s === 401, `AC-12 ${m} ${p.replace(/[0-9a-f-]{36}/, ":id")} -> 401`);
}
ok((await call("POST", "/api/staff/login", { pin: "9999" }, { auth: false })).s === 401, "wrong PIN -> 401");
ok((await call("POST", "/api/staff/login", { pin: "1234" })).s === 200 && cookie, "login ok, cookie set");
ok((await call("POST", "/api/staff/login", { pin: "1234" })).s === 200, "IP failure counter does not block a good login");

// AC-4: batch + claim
const batch = await call("POST", "/api/staff/tokens/batch", { count: 3 });
ok(batch.s === 200 && batch.j.tokens.length === 3 && batch.j.tokens[0].url.includes("/c/") && batch.j.tokens[0].qr.startsWith("data:image"), "AC-4 batch of 3 blank tokens with url + qr");
const tok = batch.j.tokens[0].id;
ok((await call("GET", `/api/tokens/${tok}`, null, { auth: false })).j.status === "unclaimed", "blank token reads as unclaimed");
ok((await call("POST", `/api/staff/tokens/${tok}/stamp`, { confirmed: true, request_id: crypto.randomUUID() })).s === 409, "cannot stamp an unclaimed token");
ok((await call("POST", `/api/staff/tokens/${tok}/claim`, { display_name: "Asha", phone: "12345" })).s === 400, "claim rejects a bad phone");
const claim = await call("POST", `/api/staff/tokens/${tok}/claim`, { display_name: "Asha", phone: "9876543210" });
ok(claim.s === 200 && claim.j.customer_id, "AC-4 claim token for a customer");
ok((await call("POST", `/api/staff/tokens/${tok}/claim`, { display_name: "X" })).s === 409, "double claim -> 409");
ok((await call("GET", "/api/tokens/not-a-uuid", null, { auth: false })).s === 404, "malformed token id -> 404");

// AC-1 / AC-3: public vs staff view
const pub = await call("GET", `/api/tokens/${tok}`, null, { auth: false });
ok(pub.j.status === "active" && pub.j.count === 0 && pub.j.target === 10 && !pub.j.staff, "AC-1 public view: 0/10, no staff fields");
const stf = await call("GET", `/api/tokens/${tok}`);
ok(stf.j.staff && stf.j.staff.phone === "9876543210", "AC-3 staff session sees staff fields on the same URL");

// AC-5: confirm + idempotency
ok((await call("POST", `/api/staff/tokens/${tok}/stamp`, { request_id: crypto.randomUUID() })).s === 400, "AC-5 stamp without confirm -> 400");
const r1 = crypto.randomUUID();
const a = await call("POST", `/api/staff/tokens/${tok}/stamp`, { confirmed: true, request_id: r1 });
const b = await call("POST", `/api/staff/tokens/${tok}/stamp`, { confirmed: true, request_id: r1 });
ok(a.j.count === 1 && b.j.count === 1, "AC-5 same request_id twice -> one stamp");

// AC-14: month key from the Asia/Kolkata clock, and month reset
const mk = (await db.query("SELECT to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY-MM') k")).rows[0].k;
ok((await db.query("SELECT month_key FROM stamp")).rows[0].month_key === mk, "AC-14 stamp month_key = Kolkata YYYY-MM");
await db.query("UPDATE stamp SET month_key = '2020-01'");
ok((await call("GET", `/api/tokens/${tok}`, null, { auth: false })).j.count === 0, "AC-14 last month's stamps do not count this month");
await db.query("DELETE FROM stamp");

// AC-5/AC-7 concurrency: customer at 9, two simultaneous stamps -> exactly one stamp
for (let i = 0; i < 9; i++) await call("POST", `/api/staff/tokens/${tok}/stamp`, { confirmed: true, request_id: crypto.randomUUID() });
ok((await call("GET", `/api/tokens/${tok}`, null, { auth: false })).j.count === 9, "9 stamps recorded");
const race = await Promise.all([1, 2, 3, 4].map(() => call("POST", `/api/staff/tokens/${tok}/stamp`, { confirmed: true, request_id: crypto.randomUUID() })));
const wins = race.filter((x) => x.s === 200), losses = race.filter((x) => x.s === 409);
ok(wins.length === 1 && wins[0].j.just_unlocked && losses.length === 3, `AC-5/7 4 racing stamps at 9 -> 1 success + unlock, 3 refused (got ${race.map((x) => x.s)})`);
const q = await db.query("SELECT (SELECT count(*) FROM redemption)::int r, (SELECT count(*) FROM stamp WHERE redemption_id IS NOT NULL)::int linked, (SELECT count(*) FROM stamp)::int total");
ok(q.rows[0].r === 1 && q.rows[0].linked === 10 && q.rows[0].total === 10, "AC-7 exactly 1 redemption, 10 linked stamps, 10 total");

// AC-6: pending reward blocks stamping; AC-11 prompts
ok((await call("POST", `/api/staff/tokens/${tok}/stamp`, { confirmed: true, request_id: crypto.randomUUID() })).s === 409, "AC-6 stamp refused while reward pending");
const pend = await call("GET", `/api/tokens/${tok}`, null, { auth: false });
ok(pend.j.reward && pend.j.reward.code === null && pend.j.count === 0 && pend.j.show_prompts, "reward pending, no code yet, prompts shown (AC-11)");

// AC-8 / AC-10: codes
const c1 = await call("POST", `/api/tokens/${tok}/show-code`, null, { auth: false });
ok(c1.s === 200 && /^\d{6}$/.test(c1.j.code) && c1.j.seconds_remaining > 890 && c1.j.seconds_remaining <= 900, "AC-8 6 digit code, ~15 min countdown");
const c1b = await call("POST", `/api/tokens/${tok}/show-code`, null, { auth: false });
ok(c1b.j.code === c1.j.code, "AC-8 second request returns the still valid code unchanged");
ok((await call("POST", `/api/staff/tokens/${tok}/redeem`, { code: c1.j.code === "000000" ? "000001" : "000000" })).s === 400, "AC-10 wrong code -> 400");
ok((await call("POST", `/api/staff/tokens/${tok}/redeem`, { code: "12" })).s === 400, "malformed code -> 400");
// expire it past the grace period
await db.query("UPDATE redemption SET code_expires_at = now() - interval '10 minutes'");
ok((await call("POST", `/api/staff/tokens/${tok}/redeem`, { code: c1.j.code })).s === 400, "AC-10 expired code beyond grace -> 400");
const c2 = await call("POST", `/api/tokens/${tok}/show-code`, null, { auth: false });
ok(c2.s === 200 && c2.j.seconds_remaining > 890, "AC-10 new code issued after expiry");
ok((await db.query("SELECT count(*)::int n FROM redemption")).rows[0].n === 1, "AC-10 same pending reward reused, never a second");
// grace: expired 30s ago still redeems
await db.query("UPDATE redemption SET code_expires_at = now() - interval '30 seconds'");
const red = await call("POST", `/api/staff/tokens/${tok}/redeem`, { code: c2.j.code });
ok(red.s === 200 && red.j.redeemed_at, "AC-9 correct code within grace redeems");
ok((await call("POST", `/api/staff/tokens/${tok}/redeem`, { code: c2.j.code })).s === 409, "second redeem -> 409 no pending reward");
const after = await call("GET", `/api/tokens/${tok}`, null, { auth: false });
ok(after.j.count === 0 && !after.j.reward && after.j.show_prompts, "AC-9/11 count back to 0, prompts persist this month");
ok((await call("POST", `/api/staff/tokens/${tok}/stamp`, { confirmed: true, request_id: crypto.randomUUID() })).j.count === 1, "new cycle starts");
// AC-11 end of month
await db.query("UPDATE redemption SET redeemed_at = redeemed_at - interval '40 days'");
ok(!(await call("GET", `/api/tokens/${tok}`, null, { auth: false })).j.show_prompts, "AC-11 prompts gone after the redeemed month ends");

// AC-13 / AC-2: replace + deactivate
const rep = await call("POST", `/api/staff/tokens/${tok}/replace`);
ok(rep.s === 200 && rep.j.id !== tok, "AC-13 replace issues a new token");
const old = await call("GET", `/api/tokens/${tok}`, null, { auth: false });
ok(old.j.status === "inactive" && old.j.inactive && old.j.name === null && old.j.count === 0, "AC-2 old token shows inactive and leaks nothing");
ok((await call("POST", `/api/staff/tokens/${tok}/stamp`, { confirmed: true, request_id: crypto.randomUUID() })).s === 410, "AC-2 stamp on revoked token -> 410");
ok((await call("POST", `/api/tokens/${tok}/show-code`, null, { auth: false })).s === 410, "AC-2 show-code on revoked token -> 410");
ok((await call("POST", `/api/staff/tokens/${tok}/replace`)).s === 409, "replacing an already replaced token -> 409");
const nu = await call("GET", `/api/tokens/${rep.j.id}`, null, { auth: false });
ok(nu.j.status === "active" && nu.j.count === 1 && nu.j.name === "Asha", "AC-13 replacement keeps name and history");
ok((await call("POST", `/api/staff/tokens/${rep.j.id}/deactivate`)).j.is_active === false, "AC-13 deactivate");
ok((await call("POST", `/api/staff/tokens/${rep.j.id}/replace`)).s === 200, "replace works after a deactivate (lost tag)");
const cd = await call("GET", `/api/staff/customers/${claim.j.customer_id}`);
ok(cd.s === 200 && cd.j.recent_stamps.length >= 1, "staff customer detail");

// show-code rate limit (public)
const t2 = (await call("POST", "/api/staff/tokens/batch", { count: 1 })).j.tokens[0].id;
await call("POST", `/api/staff/tokens/${t2}/claim`, {});
let last = 0;
for (let i = 0; i < 12; i++) last = (await call("POST", `/api/tokens/${t2}/show-code`, null, { auth: false })).s;
ok(last === 429, "show-code rate limited (429), after 409s count too");

// AC-12: PIN rotation kills old sessions
const oldCookie = cookie;
ok((await call("POST", "/api/staff/pin/rotate", { current_pin: "0000", new_pin: "5678" })).s === 401, "rotate with wrong current PIN -> 401");
ok((await call("POST", "/api/staff/pin/rotate", { current_pin: "1234", new_pin: "5678" })).s === 200, "rotate PIN");
cookie = oldCookie;
ok((await call("POST", "/api/staff/tokens/batch", { count: 1 })).s === 401, "AC-12 old session invalid after PIN change");
cookie = "";
ok((await call("POST", "/api/staff/login", { pin: "5678" })).s === 200, "login with new PIN");
// restore PIN for later manual use
await call("POST", "/api/staff/pin/rotate", { current_pin: "5678", new_pin: "1234" });
// expired / tampered cookie
const tampered = cookie.replace(/.$/, (c) => (c === "A" ? "B" : "A"));
cookie = tampered;
ok((await call("POST", "/api/staff/tokens/batch", { count: 1 })).s === 401, "AC-12 tampered cookie -> 401");

// login brute force: 5 per IP
await db.query("DELETE FROM attempt");
cookie = "";
const codes = [];
for (let i = 0; i < 7; i++) codes.push((await call("POST", "/api/staff/login", { pin: "0000" }, { auth: false })).s);
ok(codes.join() === "401,401,401,401,401,429,429", `login rate limit after 5 failures (${codes})`);
await db.query("DELETE FROM attempt");
await db.end();
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
