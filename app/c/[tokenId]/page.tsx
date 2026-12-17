import { notFound } from "next/navigation";
import { CardClient } from "@/components/CardClient";
import { isUuid } from "@/lib/errors";
import { getCardView } from "@/lib/service";
import { isStaff } from "@/lib/session";

export default async function CardPage({ params }: { params: Promise<{ tokenId: string }> }) {
  const { tokenId } = await params;
  if (!isUuid(tokenId)) notFound();
  // Which view renders is decided here, on the server, from the verified session (AC-3).
  const staff = await isStaff();
  const view = await getCardView(tokenId, staff);
  if (!view) notFound();
  return <CardClient initial={view} staff={staff} />;
}
