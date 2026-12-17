import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { clearSessionCookie, requireStaff } from "@/lib/session";

export const POST = route(async () => {
  await requireStaff();
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
});
