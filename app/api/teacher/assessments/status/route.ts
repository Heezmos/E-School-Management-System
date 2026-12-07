import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "teacher" || !ctx.schoolId) {
    return NextResponse.json({ error: "Teacher access required." }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const admin = createAdminClient();
  const { data: teacher, error: teacherError } = await admin.from("teachers")
    .select("id,status")
    .eq("school_id", ctx.schoolId)
    .eq("profile_id", ctx.user.id)
    .maybeSingle();
  if (teacherError) return NextResponse.json({ error: "Unable to verify teacher profile." }, { status: 500 });
  if (!teacher || teacher.status !== "active") return NextResponse.json({ error: "Active teacher profile not found." }, { status: 404 });

  const { data: assessment, error: assessmentError } = await admin.from("assessments")
    .select("id,status,class_id,academic_year_id,term_id,submitted_at,approved_at,approved_by,published_at")
    .eq("id", body.assessment_id)
    .eq("school_id", ctx.schoolId)
    .eq("teacher_id", teacher.id)
    .maybeSingle();
  if (assessmentError) return NextResponse.json({ error: "Unable to load assessment." }, { status: 500 });
  if (!assessment || !["draft", "completed", "returned"].includes(assessment.status)) {
    return NextResponse.json({ error: "Assessment cannot be submitted in its current state." }, { status: 400 });
  }

  const [enrollmentResult, scoreResult] = await Promise.all([
    admin.from("student_enrollments")
      .select("id", { count: "exact", head: true })
      .eq("school_id", ctx.schoolId)
      .eq("academic_year_id", assessment.academic_year_id)
      .eq("class_id", assessment.class_id)
      .eq("enrollment_status", "active"),
    admin.from("student_scores")
      .select("id", { count: "exact", head: true })
      .eq("school_id", ctx.schoolId)
      .eq("assessment_id", assessment.id)
  ]);
  if (enrollmentResult.error || scoreResult.error) {
    return NextResponse.json({ error: "Unable to verify assessment score completeness." }, { status: 500 });
  }
  const enrolledCount = enrollmentResult.count || 0;
  const scoreCount = scoreResult.count || 0;
  if (!enrolledCount) return NextResponse.json({ error: "This class has no active students to assess." }, { status: 400 });
  if (scoreCount !== enrolledCount) {
    return NextResponse.json({ error: `Complete all student scores before submitting (${scoreCount}/${enrolledCount} entered).` }, { status: 400 });
  }

  const now = new Date().toISOString();
  const patch = { status: "submitted", submitted_at: now, approved_at: null, approved_by: null, published_at: null };
  const { data: updated, error: updateError } = await admin.from("assessments")
    .update(patch)
    .eq("id", assessment.id)
    .eq("school_id", ctx.schoolId)
    .eq("status", assessment.status)
    .select("id")
    .maybeSingle();
  if (updateError) return NextResponse.json({ error: "Unable to submit assessment." }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "Assessment changed concurrently. Refresh and retry." }, { status: 409 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_submit_assessment",
    entity_type: "assessment",
    entity_id: assessment.id,
    old_values: { status: assessment.status, submitted_at: assessment.submitted_at, approved_at: assessment.approved_at, approved_by: assessment.approved_by, published_at: assessment.published_at },
    new_values: patch,
    metadata: { students: enrolledCount }
  });
  if (auditError) {
    const restore = await admin.from("assessments")
      .update({
        status: assessment.status,
        submitted_at: assessment.submitted_at,
        approved_at: assessment.approved_at,
        approved_by: assessment.approved_by,
        published_at: assessment.published_at
      })
      .eq("id", assessment.id)
      .eq("school_id", ctx.schoolId)
      .eq("status", "submitted");
    return NextResponse.json({
      error: restore.error
        ? "Assessment submission audit failed and the previous state could not be restored. Reconciliation is required."
        : "Assessment submission was rolled back because audit logging failed."
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
