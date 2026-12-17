import { NextResponse } from "next/server";
import { body, clientIp, route } from "@/lib/http";
import { login } from "@/lib/pin";
import { setSessionCookie } from "@/lib/session";

export const POST = route(async (req) => {
  const { pin } = await body(req);
  const version = await login(pin, clientIp(req));
  await setSessionCookie(version);
  return NextResponse.json({ ok: true });
});
