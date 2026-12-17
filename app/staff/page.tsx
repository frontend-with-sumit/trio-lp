import { StaffClient } from "@/components/StaffClient";
import { isUuid } from "@/lib/errors";
import { isStaff } from "@/lib/session";

export const metadata = { title: "Staff · The Trio Joint" };

// Only ever return to a tag page on this site, never an arbitrary address.
function safeNext(v: string | string[] | undefined): string | null {
  const m = typeof v === "string" ? /^\/c\/([0-9a-f-]{36})$/i.exec(v) : null;
  return m && isUuid(m[1]) ? v as string : null;
}

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  return <StaffClient loggedIn={await isStaff()} next={next} />;
}
