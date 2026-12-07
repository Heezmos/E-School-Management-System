import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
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

  const { data: assignment, error: assignmentError } = await admin.from("teacher_assignments")
    .select("id,academic_year_id,term_id,class_id,subject_id")
    .eq("school_id", ctx.schoolId)
    .eq("teacher_id", teacher.id)
    .eq("id", body.assignment_id)
    .eq("status", "active")
    .maybeSingle();
  if (assignmentError) return NextResponse.json({ error: "Unable to verify teacher assignment." }, { status: 500 });
  if (!assignment) return NextResponse.json({ error: "You are not assigned to this class and subject." }, { status: 403 });

  const termId = String(body.term_id || assignment.term_id || "");
  if (!termId) return NextResponse.json({ error: "Select a term for this assessment." }, { status: 400 });
  const { data: term, error: termError } = await admin.from("terms")
    .select("id,academic_year_id,start_date,end_date")
    .eq("id", termId)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (termError) return NextResponse.json({ error: "Unable to verify assessment term." }, { status: 500 });
  if (!term || term.academic_year_id !== assignment.academic_year_id) {
    return NextResponse.json({ error: "Selected term does not match the teacher assignment's academic year." }, { status: 400 });
  }

  const { data: category, error: categoryError } = await admin.from("assessment_categories")
    .select("id,academic_year_id,term_id,default_weight")
    .eq("id", body.assessment_category_id)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (categoryError) return NextResponse.json({ error: "Unable to verify assessment category." }, { status: 500 });
  if (!category || category.academic_year_id !== assignment.academic_year_id ||
      (category.term_id && category.term_id !== termId)) {
    return NextResponse.json({ error: "Assessment category does not match the assignment period." }, { status: 400 });
  }

  const title = String(body.title || "").trim();
  const maximum = Number(body.maximum_score);
  const weight = Number(body.weight_percentage);
  const assessmentDate = String(body.assessment_date || "");
  if (!title || title.length > 180 || !/^\d{4}-\d{2}-\d{2}$/.test(assessmentDate) ||
      !Number.isFinite(maximum) || maximum <= 0 ||
      !Number.isFinite(weight) || weight < 0 || weight > 100) {
    return NextResponse.json({ error: "Enter valid assessment details." }, { status: 400 });
  }
  if (assessmentDate < String(term.start_date) || assessmentDate > String(term.end_date)) {
    return NextResponse.json({ error: "Assessment date must fall within the selected term." }, { status: 400 });
  }

  const row = {
    school_id: ctx.schoolId,
    academic_year_id: assignment.academic_year_id,
    term_id: termId,
    class_id: assignment.class_id,
    subject_id: assignment.subject_id,
    teacher_id: teacher.id,
    assessment_category_id: category.id,
    title,
    description: String(body.description || "").trim().slice(0, 2000) || null,
    maximum_score: maximum,
    weight_percentage: weight,
    assessment_date: assessmentDate,
    status: "draft"
  };
  const { data: created, error: createError } = await admin.from("assessments")
    .insert(row)
    .select("id")
    .single();
  if (createError || !created) return NextResponse.json({ error: "Unable to create assessment." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_create_assessment",
    entity_type: "assessment",
    entity_id: created.id,
    new_values: { title, class_id: assignment.class_id, subject_id: assignment.subject_id, term_id: termId }
  });
  if (auditError) {
    const rollback = await admin.from("assessments").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: rollback.error ? "Assessment audit failed and rollback requires reconciliation." : "Assessment was rolled back because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: created.id });
}
