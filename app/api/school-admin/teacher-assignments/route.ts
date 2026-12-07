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

  const teacherId = String(body.teacher_id || "");
  const yearId = String(body.academic_year_id || "");
  const termId = String(body.term_id || "") || null;
  const classId = String(body.class_id || "");
  const subjectId = String(body.subject_id || "");
  const type = String(body.assignment_type || "subject_teacher");
  if (!teacherId || !yearId || !classId || !subjectId) {
    return NextResponse.json({ error: "Teacher, academic year, class and subject are required." }, { status: 400 });
  }
  if (!["subject_teacher", "class_teacher"].includes(type)) {
    return NextResponse.json({ error: "Invalid teacher assignment type." }, { status: 400 });
  }

  const admin = createAdminClient();
  const [teacher, year, klass, subject] = await Promise.all([
    admin.from("teachers").select("id,status").eq("id", teacherId).eq("school_id", ctx.schoolId).maybeSingle(),
    admin.from("academic_years").select("id").eq("id", yearId).eq("school_id", ctx.schoolId).maybeSingle(),
    admin.from("classes").select("id,academic_year_id,status").eq("id", classId).eq("school_id", ctx.schoolId).maybeSingle(),
    admin.from("subjects").select("id,status").eq("id", subjectId).eq("school_id", ctx.schoolId).maybeSingle()
  ]);
  if (teacher.error || year.error || klass.error || subject.error) {
    return NextResponse.json({ error: "Unable to validate teacher assignment references." }, { status: 500 });
  }
  if (!teacher.data || !year.data || !klass.data || !subject.data) {
    return NextResponse.json({ error: "One or more selected records do not belong to this school." }, { status: 400 });
  }
  if (klass.data.academic_year_id !== yearId) {
    return NextResponse.json({ error: "Selected class does not belong to the selected academic year." }, { status: 400 });
  }

  if (termId) {
    const { data: term, error: termError } = await admin.from("terms")
      .select("id,academic_year_id")
      .eq("id", termId)
      .eq("school_id", ctx.schoolId)
      .maybeSingle();
    if (termError) return NextResponse.json({ error: "Unable to verify selected term." }, { status: 500 });
    if (!term || term.academic_year_id !== yearId) {
      return NextResponse.json({ error: "Selected term does not belong to the selected academic year." }, { status: 400 });
    }
  }

  if (teacher.data.status !== "active" || klass.data.status !== "active" || subject.data.status !== "active") {
    return NextResponse.json({ error: "Teacher, class and subject must be active before assignment." }, { status: 400 });
  }

  const { data: existing, error: existingError } = await admin.from("teacher_assignments")
    .select("id")
    .eq("school_id", ctx.schoolId)
    .eq("teacher_id", teacherId)
    .eq("academic_year_id", yearId)
    .eq("class_id", classId)
    .eq("subject_id", subjectId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (existingError) return NextResponse.json({ error: "Unable to check existing teacher assignments." }, { status: 500 });
  if (existing) return NextResponse.json({ error: "This teacher already has an active assignment for the selected class and subject." }, { status: 409 });

  const row = {
    school_id: ctx.schoolId,
    teacher_id: teacherId,
    academic_year_id: yearId,
    term_id: termId,
    class_id: classId,
    subject_id: subjectId,
    assignment_type: type,
    status: "active"
  };
  const { data: created, error: createError } = await admin.from("teacher_assignments")
    .insert(row)
    .select("id")
    .single();
  if (createError || !created) return NextResponse.json({ error: "Unable to create teacher assignment." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_assignment_created",
    entity_type: "teacher_assignment",
    entity_id: created.id,
    new_values: row
  });
  if (auditError) {
    const rollback = await admin.from("teacher_assignments").delete()
      .eq("id", created.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: rollback.error ? "Assignment audit failed and rollback requires reconciliation." : "New assignment was removed because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: created.id });
}

export async function PATCH(request: Request) {
  const ctx = await getSchoolAdmin();
  if (!ctx) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  const id = String(body.id || "");
  const status = String(body.status || "");
  if (!id || !["active", "inactive"].includes(status)) {
    return NextResponse.json({ error: "Valid assignment and status are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: old, error: readError } = await admin.from("teacher_assignments")
    .select("id,status,updated_at")
    .eq("id", id)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load teacher assignment." }, { status: 500 });
  if (!old) return NextResponse.json({ error: "Assignment not found." }, { status: 404 });

  const { data: updated, error: updateError } = await admin.from("teacher_assignments")
    .update({ status })
    .eq("id", id)
    .eq("school_id", ctx.schoolId)
    .eq("status", old.status)
    .select("id")
    .maybeSingle();
  if (updateError) return NextResponse.json({ error: "Unable to update teacher assignment." }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "Assignment changed concurrently. Refresh and retry." }, { status: 409 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_assignment_status_changed",
    entity_type: "teacher_assignment",
    entity_id: id,
    old_values: { status: old.status },
    new_values: { status }
  });
  if (auditError) {
    const restore = await admin.from("teacher_assignments").update({ status: old.status, updated_at: old.updated_at })
      .eq("id", id).eq("school_id", ctx.schoolId).eq("status", status);
    return NextResponse.json({ error: restore.error ? "Assignment audit failed and rollback requires reconciliation." : "Assignment status was restored because audit logging failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const ctx = await getSchoolAdmin();
  if (!ctx) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "Assignment id is required." }, { status: 400 });

  const admin = createAdminClient();
  const { data: old, error: readError } = await admin.from("teacher_assignments")
    .select("*")
    .eq("id", id)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load teacher assignment." }, { status: 500 });
  if (!old) return NextResponse.json({ error: "Assignment not found." }, { status: 404 });

  // Preserve historical assignment references; removal is a soft deactivation.
  const { data: updated, error: updateError } = await admin.from("teacher_assignments")
    .update({ status: "inactive" })
    .eq("id", id)
    .eq("school_id", ctx.schoolId)
    .eq("status", old.status)
    .select("id")
    .maybeSingle();
  if (updateError) return NextResponse.json({ error: "Unable to remove teacher assignment." }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "Assignment changed concurrently. Refresh and retry." }, { status: 409 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_assignment_removed",
    entity_type: "teacher_assignment",
    entity_id: id,
    old_values: old,
    new_values: { status: "inactive" }
  });
  if (auditError) {
    const restore = await admin.from("teacher_assignments").update({ status: old.status, updated_at: old.updated_at })
      .eq("id", id).eq("school_id", ctx.schoolId).eq("status", "inactive");
    return NextResponse.json({ error: restore.error ? "Assignment removal audit failed and rollback requires reconciliation." : "Assignment was restored because audit logging failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
