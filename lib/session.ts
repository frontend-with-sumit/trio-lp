import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { env, SESSION_HOURS } from "./config";
import { query } from "./db";
import { HttpError } from "./errors";

export const COOKIE = "staff_session";

type Payload = { role: "staff"; pin_version: number; exp: number };

const sign = (body: string) => createHmac("sha256", env.sessionSecret).update(body).digest("base64url");

export function makeSessionValue(pinVersion: number): { value: string; maxAge: number } {
  const maxAge = SESSION_HOURS * 3600;
  const payload: Payload = { role: "staff", pin_version: pinVersion, exp: Math.floor(Date.now() / 1000) + maxAge };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { value: `${body}.${sign(body)}`, maxAge };
}

export async function setSessionCookie(pinVersion: number) {
  const { value, maxAge } = makeSessionValue(pinVersion);
  (await cookies()).set(COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(COOKIE);
}

/** Verifies signature, expiry, and pin_version against the database. Never trusts the client. */
export async function isStaff(): Promise<boolean> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return false;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return false;
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  let p: Payload;
  try { p = JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return false; }
  if (p.role !== "staff" || typeof p.exp !== "number" || p.exp < Date.now() / 1000) return false;
  const rows = await query<{ pin_version: number }>("SELECT pin_version FROM shop_settings WHERE id = 1");
  return rows[0]?.pin_version === p.pin_version;
}

/** Call at the top of every /api/staff/* handler (AC-12). */
export async function requireStaff() {
  if (!(await isStaff())) throw new HttpError(401, "Staff login required");
}
