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
  const yearId = String(body.academic_year_id || "");
  const classId = String(body.class_id || "");
  if (!studentId || !yearId || !classId) {
    return NextResponse.json({ error: "Student, academic year and class are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const [student, year, klass] = await Promise.all([
    admin.from("students").select("id,status").eq("id", studentId).eq("school_id", ctx.schoolId).maybeSingle(),
    admin.from("academic_years").select("id,status").eq("id", yearId).eq("school_id", ctx.schoolId).maybeSingle(),
    admin.from("classes").select("id,academic_year_id,status,capacity").eq("id", classId).eq("school_id", ctx.schoolId).maybeSingle()
  ]);
  if (student.error || year.error || klass.error) {
    return NextResponse.json({ error: "Unable to validate student, academic year and class." }, { status: 500 });
  }
  if (!student.data || !year.data || !klass.data) {
    return NextResponse.json({ error: "Selected student, year or class does not belong to this school." }, { status: 400 });
  }
  if (klass.data.academic_year_id !== yearId) {
    return NextResponse.json({ error: "Selected class does not belong to the selected academic year." }, { status: 400 });
  }
  if (student.data.status !== "active" || klass.data.status !== "active") {
    return NextResponse.json({ error: "Student and class must be active before enrollment." }, { status: 400 });
  }

  const { data: existing, error: existingError } = await admin.from("student_enrollments")
    .select("id,class_id,enrollment_status,promotion_status,completed_at,updated_at")
    .eq("school_id", ctx.schoolId)
    .eq("student_id", studentId)
    .eq("academic_year_id", yearId)
    .eq("enrollment_status", "active")
    .limit(1)
    .maybeSingle();
  if (existingError) return NextResponse.json({ error: "Unable to check existing student enrollment." }, { status: 500 });
  if (existing?.class_id === classId) {
    return NextResponse.json({ error: "Student is already actively enrolled in this class for the selected academic year." }, { status: 409 });
  }

  if (klass.data.capacity) {
    const { count, error: capacityError } = await admin.from("student_enrollments")
      .select("id", { count: "exact", head: true })
      .eq("school_id", ctx.schoolId)
      .eq("class_id", classId)
      .eq("academic_year_id", yearId)
      .eq("enrollment_status", "active");
    if (capacityError) return NextResponse.json({ error: "Unable to verify class capacity." }, { status: 500 });
    if ((count || 0) >= Number(klass.data.capacity)) {
      return NextResponse.json({ error: "This class has reached its configured capacity." }, { status: 409 });
    }
  }

  if (existing) {
    const { error: closeError } = await admin.from("student_enrollments")
      .update({ enrollment_status: "completed", completed_at: new Date().toISOString().slice(0, 10) })
      .eq("id", existing.id)
      .eq("school_id", ctx.schoolId)
      .eq("enrollment_status", "active");
    if (closeError) return NextResponse.json({ error: "Unable to close the student's previous active enrollment." }, { status: 500 });
  }

  const { data: created, error: createError } = await admin.from("student_enrollments").insert({
    school_id: ctx.schoolId,
    student_id: studentId,
    academic_year_id: yearId,
    class_id: classId,
    enrollment_status: "active"
  }).select("id").single();

  if (createError || !created) {
    if (existing) {
      const restore = await admin.from("student_enrollments")
        .update({ enrollment_status: existing.enrollment_status, promotion_status: existing.promotion_status, completed_at: existing.completed_at, updated_at: existing.updated_at })
        .eq("id", existing.id)
        .eq("school_id", ctx.schoolId);
      if (restore.error) return NextResponse.json({ error: "Enrollment failed and the previous enrollment could not be restored. Reconciliation is required." }, { status: 500 });
    }
    return NextResponse.json({ error: "Unable to create student enrollment." }, { status: 400 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "student_enrolled",
    entity_type: "student_enrollment",
    entity_id: created.id,
    new_values: { student_id: studentId, academic_year_id: yearId, class_id: classId, enrollment_status: "active" }
  });
  if (auditError) {
    const remove = await admin.from("student_enrollments").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
    const restore = existing
      ? await admin.from("student_enrollments").update({ enrollment_status: existing.enrollment_status, promotion_status: existing.promotion_status, completed_at: existing.completed_at, updated_at: existing.updated_at }).eq("id", existing.id).eq("school_id", ctx.schoolId)
      : { error: null };
    if (remove.error || restore.error) {
      return NextResponse.json({ error: "Enrollment audit failed and automatic rollback was incomplete. Reconciliation is required." }, { status: 500 });
    }
    return NextResponse.json({ error: "Enrollment was rolled back because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: created.id });
}

export async function PATCH(request: Request) {
  const ctx = await getSchoolAdmin();
  if (!ctx) return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const id = String(body.id || "");
  const status = String(body.enrollment_status || "");
  const promotion = body.promotion_status ? String(body.promotion_status) : null;
  if (!id || !["active", "completed", "withdrawn"].includes(status) ||
      (promotion !== null && promotion !== "promoted") ||
      (promotion === "promoted" && status !== "completed")) {
    return NextResponse.json({ error: "Valid enrollment status and promotion outcome are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: old, error: readError } = await admin.from("student_enrollments")
    .select("id,enrollment_status,promotion_status,completed_at,updated_at")
    .eq("id", id)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load enrollment." }, { status: 500 });
  if (!old) return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });

  const update = {
    enrollment_status: status,
    promotion_status: promotion,
    completed_at: status === "active" ? null : new Date().toISOString().slice(0, 10)
  };
  const { data: changed, error: updateError } = await admin.from("student_enrollments")
    .update(update)
    .eq("id", id)
    .eq("school_id", ctx.schoolId)
    .eq("enrollment_status", old.enrollment_status)
    .select("id")
    .maybeSingle();
  if (updateError) return NextResponse.json({ error: "Unable to update student enrollment." }, { status: 500 });
  if (!changed) return NextResponse.json({ error: "Enrollment changed concurrently. Refresh and retry." }, { status: 409 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "student_enrollment_updated",
    entity_type: "student_enrollment",
    entity_id: id,
    old_values: old,
    new_values: update
  });
  if (auditError) {
    const restore = await admin.from("student_enrollments")
      .update({
        enrollment_status: old.enrollment_status,
        promotion_status: old.promotion_status,
        completed_at: old.completed_at,
        updated_at: old.updated_at
      })
      .eq("id", id)
      .eq("school_id", ctx.schoolId)
      .eq("enrollment_status", status);
    return NextResponse.json({
      error: restore.error
        ? "Enrollment audit failed and the previous state could not be restored. Reconciliation is required."
        : "Enrollment changes were rolled back because audit logging failed."
    }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
