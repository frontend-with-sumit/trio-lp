import { NextResponse } from "next/server";
import { body, route } from "@/lib/http";
import { addStamp } from "@/lib/service";
import { requireStaff } from "@/lib/session";

export const POST = route(async (req, { tokenId }) => {
  await requireStaff();
  const { confirmed, request_id } = await body(req);
  return NextResponse.json(await addStamp(tokenId, confirmed, request_id));
});
