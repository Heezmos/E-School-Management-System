import { redirect } from "next/navigation";
import { getPrimaryRole, roleHome } from "@/lib/auth";

export default async function HomePage() {
  const context = await getPrimaryRole();
  redirect(roleHome(context.role));
}
