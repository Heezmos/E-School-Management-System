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

  const remark = String(body.remark || "").trim();
  const studentId = String(body.student_id || "");
  if (!studentId || !body.assignment_id || !body.term_id && !remark || !remark || remark.length > 5000) {
    return NextResponse.json({ error: "Student, term and a remark of 1–5,000 characters are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: teacher, error: teacherError } = await admin.from("teachers")
    .select("id,status")
    .eq("school_id", ctx.schoolId)
    .eq("profile_id", ctx.user.id)
    .maybeSingle();
  if (teacherError) return NextResponse.json({ error: "Unable to verify teacher profile." }, { status: 500 });
  if (!teacher || teacher.status !== "active") return NextResponse.json({ error: "Active teacher profile not found." }, { status: 404 });

  const { data: assignment, error: assignmentError } = await admin.from("teacher_assignments")
    .select("academic_year_id,term_id,class_id,subject_id")
    .eq("id", body.assignment_id)
    .eq("school_id", ctx.schoolId)
    .eq("teacher_id", teacher.id)
    .eq("status", "active")
    .maybeSingle();
  if (assignmentError) return NextResponse.json({ error: "Unable to verify teaching assignment." }, { status: 500 });
  if (!assignment) return NextResponse.json({ error: "Teaching assignment not found." }, { status: 403 });

  const termId = String(body.term_id || assignment.term_id || "");
  if (!termId) return NextResponse.json({ error: "Term is required." }, { status: 400 });
  const { data: term, error: termError } = await admin.from("terms")
    .select("id,academic_year_id")
    .eq("id", termId)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (termError) return NextResponse.json({ error: "Unable to verify selected term." }, { status: 500 });
  if (!term || term.academic_year_id !== assignment.academic_year_id) {
    return NextResponse.json({ error: "Selected term does not match the teaching assignment." }, { status: 400 });
  }

  const { data: enrollment, error: enrollmentError } = await admin.from("student_enrollments")
    .select("student_id")
    .eq("school_id", ctx.schoolId)
    .eq("student_id", studentId)
    .eq("class_id", assignment.class_id)
    .eq("academic_year_id", assignment.academic_year_id)
    .eq("enrollment_status", "active")
    .maybeSingle();
  if (enrollmentError) return NextResponse.json({ error: "Unable to verify student enrolment." }, { status: 500 });
  if (!enrollment) return NextResponse.json({ error: "Student is not enrolled in this assigned class." }, { status: 403 });

  const remarkType = String(body.remark_type || "development");
  if (!["development", "behaviour", "academic", "general"].includes(remarkType)) {
    return NextResponse.json({ error: "Invalid remark type." }, { status: 400 });
  }
  const visibility = body.visibility === "school_only" ? "school_only" : "parent_student";
  const payload = {
    school_id: ctx.schoolId,
    student_id: studentId,
    teacher_id: teacher.id,
    academic_year_id: assignment.academic_year_id,
    term_id: termId,
    class_id: assignment.class_id,
    subject_id: assignment.subject_id || null,
    remark_type: remarkType,
    remark,
    visibility
  };
  const { data: created, error: insertError } = await admin.from("teacher_remarks")
    .insert(payload)
    .select("id")
    .single();
  if (insertError || !created) return NextResponse.json({ error: "Unable to save teacher remark." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_add_student_remark",
    entity_type: "teacher_remark",
    entity_id: created.id,
    metadata: { student_id: studentId, remark_type: remarkType, visibility }
  });
  if (auditError) {
    const rollback = await admin.from("teacher_remarks").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: rollback.error ? "Remark audit failed and rollback requires reconciliation." : "Teacher remark was removed because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: created.id });
}
