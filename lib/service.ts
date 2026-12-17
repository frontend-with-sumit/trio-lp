import { randomInt, timingSafeEqual } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import QRCode from "qrcode";
import { CODE_GRACE_SECONDS, CODE_VALIDITY_MINUTES, env, MAX_BATCH, STAMPS_PER_REWARD } from "./config";
import { getPool, query, tx } from "./db";
import { HttpError } from "./errors";
import { hit } from "./ratelimit";

// Calendar month in the shop's local time, always computed by the database (AC-14).
const MONTH_NOW = "to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')";

type TokenRow = { id: string; customer_id: string | null; is_active: boolean };

export type CardView = {
  token_id: string;
  status: "unclaimed" | "inactive" | "active";
  inactive: boolean;
  name: string | null;
  count: number;
  target: number;
  reward: null | { code: string | null; seconds_remaining: number };
  show_prompts: boolean;
  review_url: string;
  instagram_handle: string;
  // staff only
  staff?: { customer_id: string | null; phone: string | null; recent: { at: string; kind: "stamp" | "redeemed" }[] };
};

export async function getCardView(tokenId: string, staff: boolean): Promise<CardView | null> {
  const t = (await query<TokenRow & { name: string | null; phone: string | null }>(
    `SELECT t.id, t.customer_id, t.is_active, c.display_name AS name, c.phone
       FROM tag_token t LEFT JOIN customer c ON c.id = t.customer_id WHERE t.id = $1`,
    [tokenId],
  ))[0];
  if (!t) return null;

  const base: CardView = {
    token_id: t.id,
    status: !t.is_active ? "inactive" : t.customer_id ? "active" : "unclaimed",
    inactive: !t.is_active,
    name: null,
    count: 0,
    target: STAMPS_PER_REWARD,
    reward: null,
    show_prompts: false,
    review_url: env.googleReviewUrl,
    instagram_handle: env.instagramHandle,
  };
  if (staff) base.staff = { customer_id: t.customer_id, phone: t.phone, recent: [] };
  // A revoked token shows only the inactive state (AC-2); nothing about the customer leaks.
  if (!t.is_active || !t.customer_id) return base;

  base.name = t.name;
  const cid = t.customer_id;
  const [counts, pending, redeemedThisMonth] = await Promise.all([
    query<{ n: number }>(
      `SELECT count(*)::int AS n FROM stamp WHERE customer_id = $1 AND redemption_id IS NULL AND month_key = ${MONTH_NOW}`,
      [cid],
    ),
    query<{ code: string | null; secs: number | null }>(
      `SELECT code, CASE WHEN code_expires_at > now() THEN ceil(extract(epoch FROM code_expires_at - now()))::int END AS secs
         FROM redemption WHERE customer_id = $1 AND redeemed_at IS NULL`,
      [cid],
    ),
    // AC-11: prompts last until the end of the calendar month in which the reward was redeemed.
    query<{ ok: boolean }>(
      `SELECT true AS ok FROM redemption WHERE customer_id = $1 AND redeemed_at IS NOT NULL
         AND to_char(redeemed_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') = ${MONTH_NOW} LIMIT 1`,
      [cid],
    ),
  ]);
  base.count = counts[0].n;
  if (pending[0]) {
    const live = pending[0].secs != null && pending[0].code != null;
    base.reward = { code: live ? pending[0].code : null, seconds_remaining: live ? pending[0].secs! : 0 };
  }
  base.show_prompts = !!pending[0] || redeemedThisMonth.length > 0;

  if (staff) {
    const recent = await query<{ at: string; kind: "stamp" | "redeemed" }>(
      `(SELECT created_at AS at, 'stamp' AS kind FROM stamp WHERE customer_id = $1)
       UNION ALL
       (SELECT redeemed_at AS at, 'redeemed' AS kind FROM redemption WHERE customer_id = $1 AND redeemed_at IS NOT NULL)
       ORDER BY at DESC LIMIT 10`,
      [cid],
    );
    base.staff!.recent = recent;
  }
  return base;
}

// ---------- tokens ----------

export async function createBatch(count: number) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_BATCH) {
    throw new HttpError(400, `count must be a whole number from 1 to ${MAX_BATCH}`);
  }
  const rows = await query<{ id: string }>(
    "INSERT INTO tag_token (customer_id) SELECT NULL FROM generate_series(1, $1::int) RETURNING id",
    [count],
  );
  return Promise.all(rows.map((r) => tagLink(r.id)));
}

export async function tagLink(id: string) {
  const url = `${env.appBaseUrl}/c/${id}`;
  return { id, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 320 }) };
}

export async function claimToken(tokenId: string, nameIn: unknown, phoneIn: unknown) {
  const name = clean(nameIn, "display_name");
  const phone = clean(phoneIn, "phone");
  if (name && name.length > 50) throw new HttpError(400, "display_name must be 50 characters or fewer");
  if (phone && !/^[6-9]\d{9}$/.test(phone)) throw new HttpError(400, "phone must be a 10 digit Indian mobile number");
  return tx(async (c) => {
    const t = (await c.query<TokenRow>("SELECT id, customer_id, is_active FROM tag_token WHERE id = $1 FOR UPDATE", [tokenId])).rows[0];
    if (!t) throw new HttpError(404, "Not found");
    if (!t.is_active || t.customer_id) throw new HttpError(409, "This tag is already claimed or no longer active");
    const cust = (await c.query<{ id: string }>(
      "INSERT INTO customer (display_name, phone) VALUES ($1, $2) RETURNING id", [name, phone],
    )).rows[0];
    await c.query("UPDATE tag_token SET customer_id = $2, claimed_at = now() WHERE id = $1", [tokenId, cust.id]);
    return { customer_id: cust.id };
  });
}

function clean(v: unknown, field: string): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string") throw new HttpError(400, `${field} must be text`);
  return v.trim() || null;
}

export async function deactivateToken(tokenId: string) {
  const rows = await query<{ id: string }>(
    `UPDATE tag_token SET is_active = false, revoked_at = COALESCE(revoked_at, now()) WHERE id = $1 RETURNING id`,
    [tokenId],
  );
  if (!rows[0]) throw new HttpError(404, "Not found");
  return { is_active: false };
}

export async function replaceToken(tokenId: string) {
  return tx(async (c) => {
    const old = (await c.query<TokenRow>("SELECT id, customer_id, is_active FROM tag_token WHERE id = $1", [tokenId])).rows[0];
    if (!old) throw new HttpError(404, "Not found");
    if (!old.customer_id) throw new HttpError(409, "This tag has no customer to replace it for");
    await lockCustomer(c, old.customer_id);
    const active = (await c.query<{ id: string }>(
      "SELECT id FROM tag_token WHERE customer_id = $1 AND is_active AND revoked_at IS NULL", [old.customer_id],
    )).rows;
    if (!old.is_active && active.length) throw new HttpError(409, "This tag was already replaced");
    // Revoke first, then bind the new token, so the one active token index always holds (AC-13).
    await c.query(
      "UPDATE tag_token SET is_active = false, revoked_at = COALESCE(revoked_at, now()) WHERE customer_id = $1 AND is_active",
      [old.customer_id],
    );
    const nu = (await c.query<{ id: string }>(
      "INSERT INTO tag_token (customer_id, claimed_at) VALUES ($1, now()) RETURNING id", [old.customer_id],
    )).rows[0];
    return tagLink(nu.id);
  });
}

async function lockCustomer(c: PoolClient, customerId: string) {
  await c.query("SELECT id FROM customer WHERE id = $1 FOR UPDATE", [customerId]);
}

/** Loads an active, claimed token's customer id, or throws the right error (AC-2). */
async function activeCustomerOf(c: PoolClient | Pool, tokenId: string): Promise<string> {
  const t = (await c.query<TokenRow>("SELECT id, customer_id, is_active FROM tag_token WHERE id = $1", [tokenId])).rows[0];
  if (!t) throw new HttpError(404, "Not found");
  if (!t.is_active) throw new HttpError(410, "This card is no longer active", { inactive: true });
  if (!t.customer_id) throw new HttpError(409, "This tag has not been claimed yet");
  return t.customer_id;
}

// ---------- stamping ----------

export async function addStamp(tokenId: string, confirmed: unknown, requestId: unknown) {
  if (confirmed !== true) throw new HttpError(400, "A stamp needs explicit confirmation");
  if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) throw new HttpError(400, "request_id must be a UUID");

  return tx(async (c) => {
    const cid = await activeCustomerOf(c, tokenId);
    await lockCustomer(c, cid); // serializes concurrent stamps for this customer
    // Re-check after the lock: the token may have been revoked while we waited.
    await activeCustomerOf(c, tokenId);

    const counted = async () => (await c.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM stamp WHERE customer_id = $1 AND redemption_id IS NULL AND month_key = ${MONTH_NOW}`, [cid],
    )).rows[0].n;

    // Retry of an already recorded confirm: report the original outcome, insert nothing.
    const prior = (await c.query<{ customer_id: string; redemption_id: string | null }>(
      "SELECT customer_id, redemption_id FROM stamp WHERE request_id = $1", [requestId],
    )).rows[0];
    if (prior) {
      if (prior.customer_id !== cid) throw new HttpError(409, "request_id already used");
      return { count: await counted(), just_unlocked: prior.redemption_id != null, duplicate: true };
    }

    const pending = await c.query("SELECT 1 FROM redemption WHERE customer_id = $1 AND redeemed_at IS NULL", [cid]);
    if (pending.rowCount) throw new HttpError(409, "This customer has a reward waiting. Redeem it before adding more stamps.");

    await c.query(
      `INSERT INTO stamp (customer_id, month_key, request_id) VALUES ($1, ${MONTH_NOW}, $2)`, [cid, requestId],
    );
    const n = await counted();
    if (n < STAMPS_PER_REWARD) return { count: n, just_unlocked: false };

    // AC-7: the 10th stamp creates the reward and links exactly those stamps, in this transaction.
    const red = (await c.query<{ id: string }>("INSERT INTO redemption (customer_id) VALUES ($1) RETURNING id", [cid])).rows[0];
    await c.query(
      `UPDATE stamp SET redemption_id = $2 WHERE id IN (
         SELECT id FROM stamp WHERE customer_id = $1 AND redemption_id IS NULL ORDER BY created_at DESC, id LIMIT $3)`,
      [cid, red.id, STAMPS_PER_REWARD],
    );
    return { count: 0, just_unlocked: true };
  });
}

// ---------- reward codes ----------

export async function showCode(tokenId: string) {
  const cid = await activeCustomerOf(getPool(), tokenId);
  if ((await hit(`show-code:${cid}`, 15 * 60)) > 10) throw new HttpError(429, "Too many requests. Please wait a few minutes.");

  return tx(async (c) => {
    await lockCustomer(c, cid);
    await activeCustomerOf(c, tokenId);
    const r = (await c.query<{ id: string; code: string | null; secs: number | null }>(
      `SELECT id, code, CASE WHEN code_expires_at > now() THEN ceil(extract(epoch FROM code_expires_at - now()))::int END AS secs
         FROM redemption WHERE customer_id = $1 AND redeemed_at IS NULL`, [cid],
    )).rows[0];
    if (!r) throw new HttpError(409, "No reward is waiting");
    if (r.code && r.secs) return { code: r.code, seconds_remaining: r.secs };
    // New code replaces the old one on the same pending reward (AC-10).
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const out = (await c.query<{ secs: number }>(
      `UPDATE redemption SET code = $2, code_expires_at = now() + make_interval(mins => $3)
         WHERE id = $1 RETURNING ceil(extract(epoch FROM code_expires_at - now()))::int AS secs`,
      [r.id, code, CODE_VALIDITY_MINUTES],
    )).rows[0];
    return { code, seconds_remaining: out.secs };
  });
}

export async function redeem(tokenId: string, codeIn: unknown) {
  if (typeof codeIn !== "string" || !/^\d{6}$/.test(codeIn)) throw new HttpError(400, "Enter the 6 digit code");
  const cid = await activeCustomerOf(getPool(), tokenId);
  // Guess limit: a 6 digit code must not be brute forceable through this endpoint.
  if ((await hit(`redeem:${cid}`, 15 * 60)) > 10) throw new HttpError(429, "Too many attempts. Please wait a few minutes.");

  return tx(async (c) => {
    await lockCustomer(c, cid);
    await activeCustomerOf(c, tokenId);
    const r = (await c.query<{ id: string; code: string | null; valid: boolean }>(
      `SELECT id, code, (code_expires_at IS NOT NULL AND now() <= code_expires_at + make_interval(secs => $2)) AS valid
         FROM redemption WHERE customer_id = $1 AND redeemed_at IS NULL FOR UPDATE`,
      [cid, CODE_GRACE_SECONDS],
    )).rows[0];
    if (!r) throw new HttpError(409, "No reward is waiting");
    const a = Buffer.from(codeIn);
    const b = Buffer.from(r.code ?? "000000");
    const match = r.code != null && a.length === b.length && timingSafeEqual(a, b);
    if (!match) throw new HttpError(400, "That code is not correct");
    if (!r.valid) throw new HttpError(400, "That code has expired. Ask the customer to request a new one.");
    const out = (await c.query<{ redeemed_at: string }>(
      "UPDATE redemption SET redeemed_at = now() WHERE id = $1 RETURNING redeemed_at", [r.id],
    )).rows[0];
    return { redeemed_at: out.redeemed_at };
  });
}

export async function getCustomerDetail(customerId: string) {
  const c = (await query<{ id: string; display_name: string | null; phone: string | null; created_at: string }>(
    "SELECT id, display_name, phone, created_at FROM customer WHERE id = $1", [customerId],
  ))[0];
  if (!c) throw new HttpError(404, "Not found");
  const [stamps, redemptions] = await Promise.all([
    query("SELECT id, created_at, month_key, redemption_id FROM stamp WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 30", [customerId]),
    query("SELECT id, created_at, redeemed_at FROM redemption WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 30", [customerId]),
  ]);
  return { ...c, recent_stamps: stamps, redemptions };
}
