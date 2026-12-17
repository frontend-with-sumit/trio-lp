import bcrypt from "bcryptjs";
import { query } from "./db";
import { HttpError } from "./errors";
import { clear, hit, peek } from "./ratelimit";

const PIN_RE = /^\d{4,12}$/;
export const validPin = (p: unknown): p is string => typeof p === "string" && PIN_RE.test(p);

const IP_LIMIT = 5, IP_WINDOW = 15 * 60;       // 5 failures per 15 minutes per IP
const GLOBAL_LIMIT = 20, GLOBAL_WINDOW = 3600;  // 20 failures per hour for the whole shop

/** Returns the current pin_version on success. Only failed attempts count toward the limits. */
export async function login(pin: unknown, ip: string): Promise<number> {
  const ipKey = `login:${ip}`;
  if ((await peek(ipKey, IP_WINDOW)) >= IP_LIMIT || (await peek("login:global", GLOBAL_WINDOW)) >= GLOBAL_LIMIT) {
    throw new HttpError(429, "Too many attempts. Please wait and try again.");
  }
  const s = (await query<{ pin_hash: string; pin_version: number }>("SELECT pin_hash, pin_version FROM shop_settings WHERE id = 1"))[0];
  // Always run bcrypt, even for a malformed pin, so timing does not reveal the shape.
  const ok = await bcrypt.compare(typeof pin === "string" ? pin : "", s?.pin_hash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalid.");
  if (!ok || !s) {
    await Promise.all([hit(ipKey, IP_WINDOW), hit("login:global", GLOBAL_WINDOW)]);
    throw new HttpError(401, "Wrong PIN");
  }
  await clear(ipKey);
  return s.pin_version;
}

export async function rotatePin(current: unknown, next: unknown): Promise<number> {
  if (!validPin(next)) throw new HttpError(400, "New PIN must be 4 to 12 digits");
  const s = (await query<{ pin_hash: string }>("SELECT pin_hash FROM shop_settings WHERE id = 1"))[0];
  if (typeof current !== "string" || !(await bcrypt.compare(current, s.pin_hash))) throw new HttpError(401, "Current PIN is wrong");
  const out = await query<{ pin_version: number }>(
    "UPDATE shop_settings SET pin_hash = $1, pin_version = pin_version + 1 WHERE id = 1 RETURNING pin_version",
    [await bcrypt.hash(next, 10)],
  );
  return out[0].pin_version;
}
