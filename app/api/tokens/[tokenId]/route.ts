import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { getCardView } from "@/lib/service";
import { isStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export const GET = route(async (_req, { tokenId }) => {
  const view = await getCardView(tokenId, await isStaff());
  if (!view) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
});
