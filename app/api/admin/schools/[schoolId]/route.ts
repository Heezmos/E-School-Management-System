import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: Request, { params }: { params: Promise<{ schoolId: string }> }) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const { schoolId } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const admin = createAdminClient();
  const { data: current, error: readError } = await admin.from("schools")
    .select("id,name,school_code,email,phone,address,city,country,status,updated_at")
    .eq("id", schoolId)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load school." }, { status: 500 });
  if (!current) return NextResponse.json({ error: "School not found." }, { status: 404 });

  const status = String(body.status || current.status);
  const update = {
    name: String(body.name ?? current.name).trim(),
    email: String(body.email ?? current.email ?? "").trim().toLowerCase() || null,
    phone: String(body.phone ?? current.phone ?? "").trim() || null,
    address: String(body.address ?? current.address ?? "").trim() || null,
    city: String(body.city ?? current.city ?? "").trim() || null,
    country: String(body.country ?? current.country ?? "Sierra Leone").trim() || "Sierra Leone",
    status,
    updated_at: new Date().toISOString()
  };
  if (!update.name || update.name.length > 180 ||
      (update.email !== null && (!/^\S+@\S+\.\S+$/.test(update.email) || update.email.length > 254)) ||
      (update.phone && update.phone.length > 60) ||
      (update.address && update.address.length > 300) ||
      (update.city && update.city.length > 100) || update.country.length > 100) {
    return NextResponse.json({ error: "One or more school fields are invalid or too long." }, { status: 400 });
  }
  if (!["active", "suspended"].includes(status)) {
    return NextResponse.json({ error: "School status must be active or suspended." }, { status: 400 });
  }

  const { data: changed, error: updateError } = await admin.from("schools").update(update)
    .eq("id", schoolId).eq("status", current.status).select("id").maybeSingle();
  if (updateError) return NextResponse.json({ error: "Unable to update school." }, { status: 500 });
  if (!changed) return NextResponse.json({ error: "School record changed concurrently. Refresh and retry." }, { status: 409 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: ctx.user.id,
    action: "update_school_tenant",
    entity_type: "school",
    entity_id: schoolId,
    old_values: current,
    new_values: update,
    reason: status !== current.status
      ? `Super Admin changed school status from ${current.status} to ${status}`
      : "Super Admin updated school profile"
  });
  if (auditError) {
    const rollback = await admin.from("schools").update({
      name: current.name, email: current.email, phone: current.phone,
      address: current.address, city: current.city, country: current.country,
      status: current.status,
      updated_at: current.updated_at
    }).eq("id", schoolId);
    return NextResponse.json({ error: rollback.error ? "School audit failed and rollback requires reconciliation." : "School update was rolled back because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
