import { NextResponse } from "next/server";
import { body, route } from "@/lib/http";
import { rotatePin } from "@/lib/pin";
import { requireStaff, setSessionCookie } from "@/lib/session";

export const POST = route(async (req) => {
  await requireStaff();
  const { current_pin, new_pin } = await body(req);
  const version = await rotatePin(current_pin, new_pin);
  // Every older session is now invalid; keep this device signed in with a fresh one.
  await setSessionCookie(version);
  return NextResponse.json({ ok: true });
});
