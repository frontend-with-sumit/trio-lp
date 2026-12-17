import { NextResponse } from "next/server";
import { body, route } from "@/lib/http";
import { claimToken } from "@/lib/service";
import { requireStaff } from "@/lib/session";

export const POST = route(async (req, { tokenId }) => {
  await requireStaff();
  const { display_name, phone } = await body(req);
  return NextResponse.json(await claimToken(tokenId, display_name, phone));
});
