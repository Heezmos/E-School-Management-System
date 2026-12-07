import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

async function getSchoolAdmin() {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) return null;
  return ctx;
}

export async function POST(request: Request) {
  const ctx = await getSchoolAdmin();
  if (!ctx) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const studentId = String(body.student_id || "");
  const guardianId = String(body.guardian_id || "");
  const relationship = String(body.relationship || "").trim();
  const isPrimary = body.is_primary === true;
  const canReceive = body.can_receive_notifications !== false;
  if (!studentId || !guardianId || !relationship || relationship.length > 60) {
    return NextResponse.json({ error: "Student, guardian and a valid relationship are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const [student, guardian] = await Promise.all([
    admin.from("students").select("id").eq("id", studentId).eq("school_id", ctx.schoolId).maybeSingle(),
    admin.from("guardians").select("id").eq("id", guardianId).eq("school_id", ctx.schoolId).maybeSingle()
  ]);
  if (student.error || guardian.error) return NextResponse.json({ error: "Unable to verify student and guardian records." }, { status: 500 });
  if (!student.data || !guardian.data) return NextResponse.json({ error: "Student or guardian does not belong to this school." }, { status: 400 });

  let previousPrimary: Array<{ id: string }> = [];
  if (isPrimary) {
    const { data, error } = await admin.from("student_guardians").select("id")
      .eq("school_id", ctx.schoolId).eq("student_id", studentId).eq("is_primary", true);
    if (error) return NextResponse.json({ error: "Unable to verify current primary guardian." }, { status: 500 });
    previousPrimary = data || [];
    const { error: unsetError } = await admin.from("student_guardians").update({ is_primary: false })
      .eq("school_id", ctx.schoolId).eq("student_id", studentId).eq("is_primary", true);
    if (unsetError) return NextResponse.json({ error: "Unable to change primary guardian." }, { status: 500 });
  }

  const payload = {
    school_id: ctx.schoolId,
    student_id: studentId,
    guardian_id: guardianId,
    relationship,
    is_primary: isPrimary,
    can_receive_notifications: canReceive
  };
  const { data: created, error: insertError } = await admin.from("student_guardians")
    .insert(payload).select("id").single();
  if (insertError || !created) {
    let restoreFailed = false;
    for (const row of previousPrimary) {
      const restore = await admin.from("student_guardians").update({ is_primary: true }).eq("id", row.id).eq("school_id", ctx.schoolId);
      if (restore.error) restoreFailed = true;
    }
    return NextResponse.json({ error: restoreFailed ? "Guardian relationship creation failed and primary guardian restoration requires reconciliation." : "Unable to create guardian relationship." }, { status: restoreFailed ? 500 : 400 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "guardian_linked_to_student",
    entity_type: "student_guardian",
    entity_id: created.id,
    new_values: payload
  });
  if (auditError) {
    const remove = await admin.from("student_guardians").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
    let restoreFailed = false;
    for (const row of previousPrimary) {
      const restore = await admin.from("student_guardians").update({ is_primary: true }).eq("id", row.id).eq("school_id", ctx.schoolId);
      if (restore.error) restoreFailed = true;
    }
    return NextResponse.json({ error: remove.error || restoreFailed ? "Guardian-link audit failed and rollback requires reconciliation." : "Guardian link was rolled back because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: created.id });
}

export async function PATCH(request: Request) {
  const ctx = await getSchoolAdmin();
  if (!ctx) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  const id = String(body.id || "");
  if (!id) return NextResponse.json({ error: "Link id is required." }, { status: 400 });

  const update: Record<string, unknown> = {};
  if (body.relationship !== undefined) {
    const relationship = String(body.relationship).trim();
    if (!relationship || relationship.length > 60) return NextResponse.json({ error: "Enter a valid relationship." }, { status: 400 });
    update.relationship = relationship;
  }
  if (body.is_primary !== undefined) {
    if (typeof body.is_primary !== "boolean") return NextResponse.json({ error: "Primary guardian value must be boolean." }, { status: 400 });
    update.is_primary = body.is_primary;
  }
  if (body.can_receive_notifications !== undefined) {
    if (typeof body.can_receive_notifications !== "boolean") return NextResponse.json({ error: "Notification preference must be boolean." }, { status: 400 });
    update.can_receive_notifications = body.can_receive_notifications;
  }
  if (!Object.keys(update).length) return NextResponse.json({ error: "No relationship changes were supplied." }, { status: 400 });

  const admin = createAdminClient();
  const { data: existing, error: readError } = await admin.from("student_guardians").select("*")
    .eq("id", id).eq("school_id", ctx.schoolId).maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load guardian relationship." }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "Relationship not found." }, { status: 404 });

  let previousPrimary: Array<{ id: string }> = [];
  if (update.is_primary === true) {
    const { data, error } = await admin.from("student_guardians").select("id")
      .eq("school_id", ctx.schoolId).eq("student_id", existing.student_id).eq("is_primary", true);
    if (error) return NextResponse.json({ error: "Unable to verify current primary guardian." }, { status: 500 });
    previousPrimary = (data || []).filter((row) => row.id !== id);
    const { error: unsetError } = await admin.from("student_guardians").update({ is_primary: false })
      .eq("school_id", ctx.schoolId).eq("student_id", existing.student_id).eq("is_primary", true);
    if (unsetError) return NextResponse.json({ error: "Unable to change primary guardian." }, { status: 500 });
  }

  const { data: changed, error: updateError } = await admin.from("student_guardians").update(update)
    .eq("id", id).eq("school_id", ctx.schoolId).select("id").maybeSingle();
  if (updateError || !changed) {
    const restoreExisting = await admin.from("student_guardians").update({
      relationship: existing.relationship,
      is_primary: existing.is_primary,
      can_receive_notifications: existing.can_receive_notifications
    }).eq("id", id).eq("school_id", ctx.schoolId);
    let restoreFailed = Boolean(restoreExisting.error);
    for (const row of previousPrimary) {
      const restore = await admin.from("student_guardians").update({ is_primary: true }).eq("id", row.id).eq("school_id", ctx.schoolId);
      if (restore.error) restoreFailed = true;
    }
    return NextResponse.json({ error: restoreFailed ? "Guardian relationship update failed and primary guardian restoration requires reconciliation." : "Unable to update guardian relationship." }, { status: restoreFailed ? 500 : 400 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "student_guardian_updated",
    entity_type: "student_guardian",
    entity_id: id,
    old_values: existing,
    new_values: update
  });
  if (auditError) {
    const restoreLink = await admin.from("student_guardians").update({
      relationship: existing.relationship,
      is_primary: existing.is_primary,
      can_receive_notifications: existing.can_receive_notifications
    }).eq("id", id).eq("school_id", ctx.schoolId);
    let restoreFailed = Boolean(restoreLink.error);
    for (const row of previousPrimary) {
      const restore = await admin.from("student_guardians").update({ is_primary: true }).eq("id", row.id).eq("school_id", ctx.schoolId);
      if (restore.error) restoreFailed = true;
    }
    return NextResponse.json({ error: restoreFailed ? "Guardian-link audit failed and rollback requires reconciliation." : "Guardian relationship was restored because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const ctx = await getSchoolAdmin();
  if (!ctx) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "Link id is required." }, { status: 400 });

  const admin = createAdminClient();
  const { data: existing, error: readError } = await admin.from("student_guardians").select("*")
    .eq("id", id).eq("school_id", ctx.schoolId).maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load guardian relationship." }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "Relationship not found." }, { status: 404 });

  const { error: deleteError } = await admin.from("student_guardians").delete().eq("id", id).eq("school_id", ctx.schoolId);
  if (deleteError) return NextResponse.json({ error: "Unable to remove guardian relationship." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "guardian_unlinked_from_student",
    entity_type: "student_guardian",
    entity_id: id,
    old_values: existing
  });
  if (auditError) {
    const restore = await admin.from("student_guardians").insert(existing);
    return NextResponse.json({ error: restore.error ? "Guardian unlink audit failed and restoration requires reconciliation." : "Guardian link was restored because audit logging failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
