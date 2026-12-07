import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

function addBillingPeriod(start: string, cycle: string) {
  const date = new Date(`${start}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (cycle === "monthly") date.setUTCMonth(date.getUTCMonth() + 1);
  else if (cycle === "termly") date.setUTCMonth(date.getUTCMonth() + 4);
  else if (cycle === "annual") date.setUTCFullYear(date.getUTCFullYear() + 1);
  else return null;
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  }

  const body = await readJson(request);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const schoolId = String(body.school_id || "").trim();
  const planId = String(body.plan_id || "").trim();
  const startsAt = String(body.starts_at || "").trim();
  if (!schoolId || !planId || !validDate(startsAt)) {
    return NextResponse.json({ error: "A school, plan and valid start date are required." }, { status: 400 });
  }

  const status = String(body.status || "active");
  if (!["trial", "active", "past_due", "suspended"].includes(status)) {
    return NextResponse.json({ error: "Invalid starting subscription status." }, { status: 400 });
  }

  const admin = createAdminClient();
  const [{ data: school, error: schoolError }, { data: plan, error: planError }] = await Promise.all([
    admin.from("schools").select("id,status").eq("id", schoolId).maybeSingle(),
    admin.from("subscription_plans").select("id,price,currency,billing_cycle,trial_days,is_active").eq("id", planId).maybeSingle()
  ]);

  if (schoolError || planError) {
    return NextResponse.json({ error: "Unable to verify the school and subscription plan." }, { status: 500 });
  }
  if (!school || school.status !== "active") {
    return NextResponse.json({ error: "The selected school is unavailable." }, { status: 400 });
  }
  if (!plan || plan.is_active !== true) {
    return NextResponse.json({ error: "The selected subscription plan is unavailable." }, { status: 404 });
  }

  const calculatedEnd = body.ends_at ? String(body.ends_at) : addBillingPeriod(startsAt, plan.billing_cycle);
  if (!calculatedEnd || !validDate(calculatedEnd) || calculatedEnd < startsAt) {
    return NextResponse.json({ error: "A valid subscription end date on or after the start date is required." }, { status: 400 });
  }

  const rawAmount = body.amount === "" || body.amount == null ? plan.price : Number(body.amount);
  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount < 0) {
    return NextResponse.json({ error: "Subscription amount must be a valid non-negative number." }, { status: 400 });
  }

  const currency = String(body.currency || plan.currency || "SLE").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    return NextResponse.json({ error: "A valid three-letter currency code is required." }, { status: 400 });
  }

  // Capture the current subscription states so failed replacement can be
  // compensated. A transactional RPC is still required for strict atomicity.
  const activeStatuses = ["trial", "active", "past_due", "suspended"];
  const { data: previous, error: previousError } = await admin
    .from("school_subscriptions")
    .select("id,status,updated_at")
    .eq("school_id", schoolId)
    .in("status", activeStatuses);

  if (previousError) {
    return NextResponse.json({ error: "Unable to inspect the school's current subscription." }, { status: 500 });
  }

  if (previous?.length) {
    const { error: cancelError } = await admin
      .from("school_subscriptions")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("school_id", schoolId)
      .in("status", activeStatuses);

    if (cancelError) {
      return NextResponse.json({ error: "Unable to replace the current subscription." }, { status: 500 });
    }
  }

  const payload = {
    school_id: schoolId,
    plan_id: planId,
    status,
    starts_at: startsAt,
    ends_at: calculatedEnd,
    amount,
    currency,
    notes: String(body.notes || "").trim() || null,
    created_by: ctx.user.id
  };

  const { data: created, error: insertError } = await admin
    .from("school_subscriptions")
    .insert(payload)
    .select("id")
    .single();

  if (insertError || !created) {
    let rollbackError: string | null = null;
    for (const row of previous || []) {
      const restore = await admin
        .from("school_subscriptions")
        .update({ status: row.status, updated_at: row.updated_at })
        .eq("id", row.id);
      if (restore.error) {
        rollbackError = restore.error.message;
        break;
      }
    }

    if (rollbackError) {
      console.error("E-School subscription rollback failed", {
        schoolId,
        rollbackError,
        insertError: insertError?.message
      });
      return NextResponse.json({
        error: "Subscription replacement failed and the previous subscription could not be fully restored. Platform support must reconcile this school."
      }, { status: 500 });
    }

    return NextResponse.json({ error: insertError?.message || "Unable to create the subscription." }, { status: 400 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: ctx.user.id,
    school_id: schoolId,
    action: "assign_school_subscription",
    entity_type: "school_subscription",
    entity_id: created.id,
    new_values: {
      plan_id: planId,
      status,
      starts_at: startsAt,
      ends_at: calculatedEnd,
      amount,
      currency
    },
    reason: "Super Admin assigned subscription"
  });

  if (auditError) {
    const remove = await admin.from("school_subscriptions").delete().eq("id", created.id).eq("school_id", schoolId);
    let restoreFailed = false;
    for (const row of previous || []) {
      const restore = await admin.from("school_subscriptions")
        .update({ status: row.status, updated_at: new Date().toISOString() })
        .eq("id", row.id);
      if (restore.error) restoreFailed = true;
    }
    return NextResponse.json({
      error: remove.error || restoreFailed
        ? "Subscription audit failed and automatic rollback was incomplete. Reconciliation is required."
        : "Subscription replacement was rolled back because audit logging failed."
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true, subscription_id: created.id });
}

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  }

  const body = await readJson(request);
  const allowed = new Set(["trial", "active", "past_due", "suspended", "cancelled", "expired"]);
  const id = String(body?.id || "").trim();
  const status = String(body?.status || "");
  if (!id || !allowed.has(status)) {
    return NextResponse.json({ error: "A valid subscription and status are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: current, error: lookupError } = await admin
    .from("school_subscriptions")
    .select("school_id,status,ends_at,updated_at")
    .eq("id", id)
    .maybeSingle();

  if (lookupError) {
    return NextResponse.json({ error: "Unable to verify the subscription." }, { status: 500 });
  }
  if (!current) {
    return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
  }

  const { data: changed, error: updateError } = await admin
    .from("school_subscriptions")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", current.status)
    .select("id")
    .maybeSingle();

  if (updateError) {
    return NextResponse.json({ error: "Unable to update subscription status." }, { status: 500 });
  }
  if (!changed) {
    return NextResponse.json({ error: "Subscription status changed concurrently. Refresh and retry." }, { status: 409 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: ctx.user.id,
    school_id: current.school_id,
    action: "change_subscription_status",
    entity_type: "school_subscription",
    entity_id: id,
    old_values: { status: current.status, ends_at: current.ends_at },
    new_values: { status, ends_at: current.ends_at },
    reason: "Super Admin changed subscription status"
  });

  if (auditError) {
    const restore = await admin.from("school_subscriptions")
      .update({ status: current.status, updated_at: current.updated_at })
      .eq("id", id)
      .eq("status", status);
    return NextResponse.json({
      error: restore.error
        ? "Subscription status audit failed and rollback requires reconciliation."
        : "Subscription status was restored because audit logging failed."
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
