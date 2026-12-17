import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { showCode } from "@/lib/service";

export const POST = route(async (_req, { tokenId }) => {
  return NextResponse.json(await showCode(tokenId), { headers: { "Cache-Control": "no-store" } });
});
