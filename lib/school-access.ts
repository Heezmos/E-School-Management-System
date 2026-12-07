import "server-only";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";

export async function requireSchoolOperational(schoolId?: string | null) {
  if (!schoolId) return;

  const admin = createAdminClient();
  const { data: school, error: schoolError } = await admin
    .from("schools")
    .select("id,status")
    .eq("id", schoolId)
    .maybeSingle();

  if (schoolError || !school || school.status !== "active") {
    redirect("/access-restricted?reason=school");
  }

  const { data: subscription, error: subscriptionError } = await admin
    .from("school_subscriptions")
    .select("id,status,ends_at,subscription_plans(grace_period_days)")
    .eq("school_id", schoolId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // A database error must not be interpreted as "no subscription exists".
  // No subscription remains an explicit allowed state for schools not yet
  // placed on a paid plan; a failed lookup is fail-closed.
  if (subscriptionError) {
    redirect("/access-restricted?reason=subscription");
  }
  if (!subscription) return;

  const status = String(subscription.status || "");
  if (["suspended", "expired", "cancelled"].includes(status)) {
    redirect("/access-restricted?reason=subscription");
  }

  if (["active", "trial", "past_due"].includes(status) && subscription.ends_at) {
    const grace = Number((subscription as any).subscription_plans?.grace_period_days || 0);
    const end = new Date(`${subscription.ends_at}T23:59:59Z`);
    end.setUTCDate(end.getUTCDate() + grace);
    if (Date.now() > end.getTime()) {
      redirect("/access-restricted?reason=subscription");
    }
  }

  if (!["active", "trial", "past_due"].includes(status)) {
    redirect("/access-restricted?reason=subscription");
  }
}
