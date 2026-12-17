import { StaffClient } from "@/components/StaffClient";
import { isStaff } from "@/lib/session";

export const metadata = { title: "Staff · The Trio Joint" };

export default async function StaffPage() {
  return <StaffClient loggedIn={await isStaff()} />;
}
