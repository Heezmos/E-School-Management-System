import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const statuses = new Set(["paid", "pending", "failed", "refunded"]);
const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const subscriptionId = String(body.school_subscription_id || "");
  const amount = Number(body.amount);
  const status = String(body.status || "paid");
  if (!subscriptionId || !Number.isFinite(amount) || amount <= 0 || !statuses.has(status)) {
    return NextResponse.json({ error: "Subscription, valid payment amount and status are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: subscription, error: subscriptionError } = await admin.from("school_subscriptions")
    .select("id,school_id,currency,starts_at,ends_at")
    .eq("id", subscriptionId)
    .maybeSingle();
  if (subscriptionError) return NextResponse.json({ error: "Unable to verify school subscription." }, { status: 500 });
  if (!subscription) return NextResponse.json({ error: "School subscription not found." }, { status: 404 });

  const currency = String(body.currency || subscription.currency || "SLE").trim().toUpperCase();
  const paymentDate = String(body.payment_date || new Date().toISOString().slice(0, 10));
  const periodStart = body.period_start ? String(body.period_start) : subscription.starts_at;
  const periodEnd = body.period_end ? String(body.period_end) : subscription.ends_at;
  if (!/^[A-Z]{3}$/.test(currency) || !validDate(paymentDate) ||
      (periodStart && !validDate(String(periodStart))) ||
      (periodEnd && !validDate(String(periodEnd))) ||
      (periodStart && periodEnd && String(periodEnd) < String(periodStart))) {
    return NextResponse.json({ error: "Payment currency, payment date or billing period is invalid." }, { status: 400 });
  }

  const payload = {
    school_subscription_id: subscription.id,
    school_id: subscription.school_id,
    amount,
    currency,
    payment_date: paymentDate,
    payment_method: String(body.payment_method || "").trim().slice(0, 80) || null,
    reference: String(body.reference || "").trim().slice(0, 160) || null,
    period_start: periodStart || null,
    period_end: periodEnd || null,
    status,
    notes: String(body.notes || "").trim().slice(0, 2000) || null,
    recorded_by: ctx.user.id
  };
  const attemptId = randomUUID();
  const auditValues = {
    subscription_id: subscription.id,
    amount,
    currency,
    payment_date: paymentDate,
    payment_method: payload.payment_method,
    reference: payload.reference,
    status
  };
  const { error: intentAuditError } = await admin.from("audit_logs").insert({
    user_id: ctx.user.id,
    school_id: subscription.school_id,
    action: "record_subscription_payment_requested",
    entity_type: "subscription_payment_attempt",
    entity_id: attemptId,
    new_values: auditValues,
    reason: "Super Admin initiated a subscription payment record; outcome follows"
  });
  if (intentAuditError) {
    return NextResponse.json({ error: "Payment was not recorded because its audit intent could not be written." }, { status: 500 });
  }

  const { data: payment, error: insertError } = await admin.from("subscription_payments")
    .insert(payload)
    .select("id")
    .single();
  if (insertError || !payment) {
    const failureAudit = await admin.from("audit_logs").insert({
      user_id: ctx.user.id,
      school_id: subscription.school_id,
      action: "record_subscription_payment_failed",
      entity_type: "subscription_payment_attempt",
      entity_id: attemptId,
      reason: "Subscription payment insert failed after an audited request"
    });
    return NextResponse.json({
      error: failureAudit.error
        ? "Payment insert failed and its failure audit could not be recorded. Reconciliation is required."
        : "Unable to record subscription payment."
    }, { status: failureAudit.error ? 500 : 400 });
  }

  const { error: completionAuditError } = await admin.from("audit_logs").insert({
    user_id: ctx.user.id,
    school_id: subscription.school_id,
    action: "record_subscription_payment",
    entity_type: "subscription_payment",
    entity_id: payment.id,
    new_values: { ...auditValues, attempt_id: attemptId },
    reason: "Super Admin recorded subscription payment"
  });
  if (completionAuditError) {
    return NextResponse.json({
      error: "Payment was recorded, but the completion audit event failed. The request event is preserved for reconciliation.",
      payment_id: payment.id,
      attempt_id: attemptId
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: payment.id });
}
