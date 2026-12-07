import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const cycles = new Set(["monthly", "termly", "annual", "custom"]);

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const name = String(body.name || "").trim();
  const code = String(body.code || "").trim().toUpperCase();
  const price = Number(body.price ?? 0);
  const setupFee = Number(body.setup_fee ?? 0);
  const trialDays = Number(body.trial_days ?? 0);
  const graceDays = Number(body.grace_period_days ?? 0);
  const billingCycle = String(body.billing_cycle || "monthly");
  const currency = String(body.currency || "SLE").trim().toUpperCase();
  const maxStudents = body.max_students == null || body.max_students === "" ? null : Number(body.max_students);
  const maxTeachers = body.max_teachers == null || body.max_teachers === "" ? null : Number(body.max_teachers);

  if (!name || name.length > 120 || !code || code.length > 30 || !cycles.has(billingCycle) ||
      ![price, setupFee, trialDays, graceDays].every(Number.isFinite) ||
      price < 0 || setupFee < 0 || trialDays < 0 || trialDays > 365 ||
      graceDays < 0 || graceDays > 180 || !/^[A-Z]{3}$/.test(currency) ||
      (maxStudents !== null && (!Number.isInteger(maxStudents) || maxStudents < 1)) ||
      (maxTeachers !== null && (!Number.isInteger(maxTeachers) || maxTeachers < 1))) {
    return NextResponse.json({ error: "Plan details, billing cycle, currency and limits must be valid." }, { status: 400 });
  }

  const features = String(body.features || "").split("\n").map((item) => item.trim()).filter(Boolean).slice(0, 50);
  const payload = {
    name,
    code,
    description: String(body.description || "").trim().slice(0, 2000) || null,
    billing_cycle: billingCycle,
    price,
    setup_fee: setupFee,
    trial_days: trialDays,
    grace_period_days: graceDays,
    features,
    currency,
    max_students: maxStudents,
    max_teachers: maxTeachers,
    is_active: true
  };

  const admin = createAdminClient();
  const { data: created, error: createError } = await admin.from("subscription_plans")
    .insert(payload)
    .select("id")
    .single();
  if (createError || !created) return NextResponse.json({ error: "Unable to create subscription plan." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: ctx.user.id,
    action: "create_subscription_plan",
    entity_type: "subscription_plan",
    entity_id: created.id,
    new_values: payload,
    reason: "Super Admin created subscription plan"
  });
  if (auditError) {
    const rollback = await admin.from("subscription_plans").delete().eq("id", created.id);
    return NextResponse.json({ error: rollback.error ? "Plan audit failed and rollback requires reconciliation." : "Plan was removed because audit logging failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: created.id });
}

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !body.id || typeof body.is_active !== "boolean") {
    return NextResponse.json({ error: "Plan id and a boolean availability value are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: current, error: readError } = await admin.from("subscription_plans")
    .select("is_active,name,code,updated_at")
    .eq("id", body.id)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load subscription plan." }, { status: 500 });
  if (!current) return NextResponse.json({ error: "Subscription plan not found." }, { status: 404 });

  const { data: changed, error: updateError } = await admin.from("subscription_plans")
    .update({ is_active: body.is_active, updated_at: new Date().toISOString() })
    .eq("id", body.id)
    .eq("is_active", current.is_active)
    .select("id")
    .maybeSingle();
  if (updateError) return NextResponse.json({ error: "Unable to update subscription plan." }, { status: 500 });
  if (!changed) return NextResponse.json({ error: "Plan availability changed concurrently. Refresh and retry." }, { status: 409 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: ctx.user.id,
    action: "change_subscription_plan_availability",
    entity_type: "subscription_plan",
    entity_id: body.id,
    old_values: { is_active: current.is_active },
    new_values: { is_active: body.is_active, name: current.name, code: current.code },
    reason: "Super Admin changed plan availability"
  });
  if (auditError) {
    const restore = await admin.from("subscription_plans")
      .update({ is_active: current.is_active, updated_at: current.updated_at })
      .eq("id", body.id)
      .eq("is_active", body.is_active);
    return NextResponse.json({
      error: restore.error
        ? "Plan availability audit failed and rollback requires reconciliation."
        : "Plan availability was restored because audit logging failed."
    }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
