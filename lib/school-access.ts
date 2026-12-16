import{redirect}from"next/navigation";import{createAdminClient}from"@/lib/supabase/admin";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";

export const requireSchoolOperational = cache(async function requireSchoolOperational(schoolId?: string | null) {
  if (!schoolId) return;

  const admin = createAdminClient();
  const [schoolResult, subscriptionResult] = await Promise.all([
    admin.from("schools").select("id,status").eq("id", schoolId).maybeSingle(),
    admin.from("school_subscriptions")
      .select("id,status,ends_at,subscription_plans(grace_period_days)")
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
  ]);

  const school = schoolResult.data;
  if (!school || school.status !== "active") redirect("/access-restricted?reason=school");

  const subscription = subscriptionResult.data;
  if (!subscription) return;

  const status = String(subscription.status || "");
  if (["suspended", "expired", "cancelled"].includes(status)) {
    redirect("/access-restricted?reason=subscription");
  }

  if (["active", "trial", "past_due"].includes(status) && subscription.ends_at) {
    const grace = Number((subscription as any).subscription_plans?.grace_period_days || 0);
    const end = new Date(`${subscription.ends_at}T23:59:59Z`);
    end.setUTCDate(end.getUTCDate() + grace);
    if (Date.now() > end.getTime()) redirect("/access-restricted?reason=subscription");
  }

  if (!["active", "trial", "past_due"].includes(status)) {
    redirect("/access-restricted?reason=subscription");
  }
});
