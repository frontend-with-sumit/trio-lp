import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { deactivateToken } from "@/lib/service";
import { requireStaff } from "@/lib/session";

export const POST = route(async (_req, { tokenId }) => {
  await requireStaff();
  return NextResponse.json(await deactivateToken(tokenId));
});
