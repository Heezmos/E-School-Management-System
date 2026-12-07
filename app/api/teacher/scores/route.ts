import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "teacher" || !ctx.schoolId) {
    return NextResponse.json({ error: "Teacher access required." }, { status: 403 });
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > 128_000) {
    return NextResponse.json({ error: "Score payload is too large." }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id,status")
    .eq("school_id", ctx.schoolId)
    .eq("profile_id", ctx.user.id)
    .maybeSingle();
  if (teacherError) return NextResponse.json({ error: "Unable to verify teacher profile." }, { status: 500 });
  if (!teacher || teacher.status !== "active") {
    return NextResponse.json({ error: "Active teacher profile not found." }, { status: 404 });
  }

  const { data: assessment, error: assessmentError } = await admin
    .from("assessments")
    .select("id,class_id,academic_year_id,maximum_score,weight_percentage,status")
    .eq("id", body.assessment_id)
    .eq("school_id", ctx.schoolId)
    .eq("teacher_id", teacher.id)
    .maybeSingle();
  if (assessmentError) return NextResponse.json({ error: "Unable to verify assessment access." }, { status: 500 });
  if (!assessment) return NextResponse.json({ error: "Assessment not found or not owned by you." }, { status: 403 });
  if (["approved", "published"].includes(assessment.status)) {
    return NextResponse.json({ error: "Approved or published assessments cannot be edited." }, { status: 400 });
  }

  const maximumScore = Number(assessment.maximum_score);
  const weight = Number(assessment.weight_percentage);
  if (!Number.isFinite(maximumScore) || maximumScore <= 0 || !Number.isFinite(weight) || weight < 0 || weight > 100) {
    return NextResponse.json({ error: "Assessment scoring configuration is invalid." }, { status: 409 });
  }

  const scores = Array.isArray(body.scores) ? body.scores as Record<string, unknown>[] : [];
  if (!scores.length || scores.length > 500) {
    return NextResponse.json({ error: "Provide between 1 and 500 student scores." }, { status: 400 });
  }
  const studentIds = scores.map((score) => String(score.student_id || ""));
  if (studentIds.some((id) => !id) || new Set(studentIds).size !== studentIds.length) {
    return NextResponse.json({ error: "Each student may appear only once in a score submission." }, { status: 400 });
  }

  const { data: enrolled, error: enrollmentError } = await admin
    .from("student_enrollments")
    .select("student_id")
    .eq("school_id", ctx.schoolId)
    .eq("class_id", assessment.class_id)
    .eq("academic_year_id", assessment.academic_year_id)
    .eq("enrollment_status", "active")
    .in("student_id", studentIds);
  if (enrollmentError) return NextResponse.json({ error: "Unable to verify student enrolments." }, { status: 500 });

  const allowed = new Set((enrolled || []).map((row) => row.student_id));
  const rows = scores.map((score) => {
    const rawScore = Number(score.raw_score);
    const percentage = rawScore / maximumScore * 100;
    return {
      school_id: ctx.schoolId,
      assessment_id: assessment.id,
      student_id: String(score.student_id),
      raw_score: rawScore,
      percentage_score: percentage,
      weighted_score: percentage * weight / 100,
      teacher_remark: String(score.teacher_remark || "").trim() || null,
      entered_by: ctx.user.id,
      updated_at: new Date().toISOString()
    };
  });

  if (rows.some((row) => !allowed.has(row.student_id) || !Number.isFinite(row.raw_score) || row.raw_score < 0 || row.raw_score > maximumScore)) {
    return NextResponse.json({ error: "One or more student scores are invalid or outside your assigned class." }, { status: 400 });
  }

  const { data: previousScores, error: previousScoresError } = await admin
    .from("student_scores")
    .select("*")
    .eq("school_id", ctx.schoolId)
    .eq("assessment_id", assessment.id)
    .in("student_id", studentIds);
  if (previousScoresError) {
    return NextResponse.json({ error: "Unable to snapshot existing scores before saving." }, { status: 500 });
  }

  const { error: scoreError } = await admin
    .from("student_scores")
    .upsert(rows, { onConflict: "school_id,assessment_id,student_id" });
  if (scoreError) return NextResponse.json({ error: "Unable to save student scores." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_save_scores",
    entity_type: "assessment",
    entity_id: assessment.id,
    metadata: { students: rows.length }
  });
  if (auditError) {
    const removeBatch = await admin.from("student_scores")
      .delete()
      .eq("school_id", ctx.schoolId)
      .eq("assessment_id", assessment.id)
      .in("student_id", studentIds);
    const restorePrevious = removeBatch.error || !previousScores?.length
      ? { error: removeBatch.error }
      : await admin.from("student_scores").insert(previousScores);
    return NextResponse.json({
      error: removeBatch.error || restorePrevious.error
        ? "Score audit failed and the previous score set could not be fully restored. Reconciliation is required."
        : "Scores were restored to their previous state because audit logging failed."
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
