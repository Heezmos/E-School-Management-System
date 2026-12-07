import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }
  const action = String(body.action || "");
  const admin = createAdminClient();

  const { data: assessment, error: assessmentError } = await admin
    .from("assessments")
    .select("id,status,class_id,academic_year_id,term_id,subject_id,approved_at,approved_by,published_at")
    .eq("id", body.assessment_id)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (assessmentError) return NextResponse.json({ error: "Unable to load assessment." }, { status: 500 });
  if (!assessment) return NextResponse.json({ error: "Assessment not found." }, { status: 404 });

  let patch: Record<string, unknown>;
  const now = new Date().toISOString();
  if (action === "approve" && assessment.status === "submitted") {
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
    const enrolled = enrollmentResult.count || 0;
    const scores = scoreResult.count || 0;
    if (!enrolled || scores !== enrolled) {
      return NextResponse.json({
        error: `Assessment cannot be approved until every active student has a score (${scores}/${enrolled}).`
      }, { status: 400 });
    }
    patch = { status: "approved", approved_at: now, approved_by: ctx.user.id };
  } else if (action === "return" && assessment.status === "submitted") {
    patch = { status: "returned", approved_at: null, approved_by: null, published_at: null };
  } else if (action === "publish" && assessment.status === "approved") {
    patch = { status: "published", published_at: now };
  } else {
    return NextResponse.json({ error: "This action is not valid for the current assessment status." }, { status: 400 });
  }

  const { data: updated, error: updateError } = await admin
    .from("assessments")
    .update(patch)
    .eq("id", assessment.id)
    .eq("school_id", ctx.schoolId)
    .eq("status", assessment.status)
    .select("id")
    .maybeSingle();
  if (updateError) return NextResponse.json({ error: "Unable to update assessment status." }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "Assessment status changed concurrently. Refresh and retry." }, { status: 409 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: `school_admin_${action}_assessment`,
    entity_type: "assessment",
    entity_id: assessment.id,
    old_values: { status: assessment.status, approved_at: assessment.approved_at, approved_by: assessment.approved_by, published_at: assessment.published_at },
    new_values: patch,
    metadata: {
      class_id: assessment.class_id,
      subject_id: assessment.subject_id,
      term_id: assessment.term_id
    }
  });
  if (auditError) {
    const restore = await admin.from("assessments")
      .update({
        status: assessment.status,
        approved_at: assessment.approved_at,
        approved_by: assessment.approved_by,
        published_at: assessment.published_at
      })
      .eq("id", assessment.id)
      .eq("school_id", ctx.schoolId)
      .eq("status", patch.status);
    return NextResponse.json({
      error: restore.error
        ? "Assessment audit failed and the previous status could not be restored. Reconciliation is required."
        : "Assessment status was restored because audit logging failed."
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
