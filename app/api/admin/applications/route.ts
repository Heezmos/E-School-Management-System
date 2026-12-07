import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const schoolName = String(body.school_name || "").trim();
  const contactName = String(body.contact_name || "").trim();
  const contactEmail = String(body.contact_email || "").trim().toLowerCase();
  if (!schoolName || schoolName.length > 180 || !contactName || contactName.length > 140 ||
      !/^\S+@\S+\.\S+$/.test(contactEmail) || contactEmail.length > 254) {
    return NextResponse.json({ error: "School name, contact name and a valid contact email are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const payload = {
    school_name: schoolName,
    school_code: String(body.school_code || "").trim().toUpperCase() || null,
    contact_name: contactName,
    contact_email: contactEmail,
    contact_phone: String(body.contact_phone || "").trim().slice(0, 60) || null,
    address: String(body.address || "").trim().slice(0, 300) || null,
    city: String(body.city || "").trim().slice(0, 100) || null,
    country: String(body.country || "Sierra Leone").trim().slice(0, 100),
    notes: String(body.notes || "").trim().slice(0, 2500) || null,
    status: "pending"
  };
  const { data: created, error: createError } = await admin.from("school_applications")
    .insert(payload)
    .select("id")
    .single();
  if (createError || !created) return NextResponse.json({ error: "Unable to create school application." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: ctx.user.id,
    action: "create_school_application",
    entity_type: "school_application",
    entity_id: created.id,
    new_values: payload,
    reason: "Super Admin created school application"
  });
  if (auditError) {
    const rollback = await admin.from("school_applications").delete().eq("id", created.id);
    return NextResponse.json({
      error: rollback.error
        ? "Application audit failed and rollback requires reconciliation."
        : "Application was removed because audit logging failed."
    }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: created.id });
}

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !body.application_id) {
    return NextResponse.json({ error: "A valid application is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: application, error: readError } = await admin.from("school_applications")
    .select("*")
    .eq("id", body.application_id)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load school application." }, { status: 500 });
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  if (application.status !== "pending") return NextResponse.json({ error: "This application has already been reviewed." }, { status: 409 });

  const now = new Date().toISOString();
  if (body.action === "reject") {
    const next = { status: "rejected", reviewed_by: ctx.user.id, reviewed_at: now, updated_at: now };
    const { data: changed, error: updateError } = await admin.from("school_applications")
      .update(next)
      .eq("id", application.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (updateError) return NextResponse.json({ error: "Unable to reject school application." }, { status: 500 });
    if (!changed) return NextResponse.json({ error: "Application was reviewed concurrently. Refresh and retry." }, { status: 409 });

    const { error: auditError } = await admin.from("audit_logs").insert({
      user_id: ctx.user.id,
      action: "reject_school_application",
      entity_type: "school_application",
      entity_id: application.id,
      old_values: { status: application.status, school_name: application.school_name },
      new_values: { status: "rejected", school_name: application.school_name },
      reason: "Super Admin rejected school application"
    });
    if (auditError) {
      const restore = await admin.from("school_applications").update({ status: application.status, reviewed_by: application.reviewed_by, reviewed_at: application.reviewed_at, updated_at: application.updated_at })
        .eq("id", application.id).eq("status", "rejected");
      return NextResponse.json({ error: restore.error ? "Application rejection audit failed and restoration requires reconciliation." : "Application was restored to pending because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "approve") {
    const code = String(application.school_code || `SCH${randomUUID().slice(0, 8)}`).toUpperCase();
    const slug = `${slugify(application.school_name)}-${code.toLowerCase()}`;
    const { data: school, error: schoolError } = await admin.from("schools").insert({
      name: application.school_name,
      slug,
      school_code: code,
      email: application.contact_email,
      phone: application.contact_phone,
      address: application.address,
      city: application.city,
      country: application.country || "Sierra Leone",
      status: "active"
    }).select("id,name,school_code").single();
    if (schoolError || !school) return NextResponse.json({ error: "Unable to create school from this application." }, { status: 400 });

    const next = { status: "approved", reviewed_by: ctx.user.id, reviewed_at: now, updated_at: now };
    const { data: changed, error: updateError } = await admin.from("school_applications")
      .update(next)
      .eq("id", application.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (updateError || !changed) {
      const cleanup = await admin.from("schools").delete().eq("id", school.id);
      if (cleanup.error) return NextResponse.json({ error: "Application approval raced another review and the new school could not be removed. Reconciliation is required.", school_id: school.id }, { status: 500 });
      return NextResponse.json({ error: "Application was reviewed concurrently. Refresh and retry." }, { status: 409 });
    }

    const { error: auditError } = await admin.from("audit_logs").insert({
      school_id: school.id,
      user_id: ctx.user.id,
      action: "approve_school_application",
      entity_type: "school_application",
      entity_id: application.id,
      old_values: { status: application.status, school_name: application.school_name },
      new_values: { status: "approved", school_name: application.school_name, school_id: school.id, school_code: school.school_code },
      reason: "Super Admin approved school application"
    });
    if (auditError) {
      const removeSchool = await admin.from("schools").delete().eq("id", school.id);
      const restoreApplication = await admin.from("school_applications")
        .update({ status: application.status, reviewed_by: application.reviewed_by, reviewed_at: application.reviewed_at, updated_at: application.updated_at })
        .eq("id", application.id).eq("status", "approved");
      return NextResponse.json({
        error: removeSchool.error || restoreApplication.error
          ? "Approval audit failed and automatic rollback was incomplete. Reconciliation is required."
          : "School creation and application approval were rolled back because audit logging failed."
      }, { status: 500 });
    }
    return NextResponse.json({ ok: true, school });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
