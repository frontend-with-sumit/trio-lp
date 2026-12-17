import { NextResponse } from "next/server";
import { body, route } from "@/lib/http";
import { createBatch } from "@/lib/service";
import { requireStaff } from "@/lib/session";

export const POST = route(async (req) => {
  await requireStaff();
  const { count } = await body(req);
  return NextResponse.json({ tokens: await createBatch(Number(count)) });
});
