import { NextResponse } from "next/server";
import { body, route } from "@/lib/http";
import { redeem } from "@/lib/service";
import { requireStaff } from "@/lib/session";

export const POST = route(async (req, { tokenId }) => {
  await requireStaff();
  const { code } = await body(req);
  return NextResponse.json(await redeem(tokenId, code));
});
