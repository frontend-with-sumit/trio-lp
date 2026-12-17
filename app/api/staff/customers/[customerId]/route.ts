import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { getCustomerDetail } from "@/lib/service";
import { requireStaff } from "@/lib/session";

export const GET = route(async (_req, { customerId }) => {
  await requireStaff();
  return NextResponse.json(await getCustomerDetail(customerId));
});
