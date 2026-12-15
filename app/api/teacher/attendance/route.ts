import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "teacher" || !ctx.schoolId) {
    return NextResponse.json({ error: "Teacher access required." }, { status: 403 });
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > 64_000) {
    return NextResponse.json({ error: "Attendance payload is too large." }, { status: 413 });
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

  const { data: assignment, error: assignmentError } = await admin
    .from("teacher_assignments")
    .select("id,academic_year_id,term_id,class_id")
    .eq("id", body.assignment_id)
    .eq("school_id", ctx.schoolId)
    .eq("teacher_id", teacher.id)
    .eq("status", "active")
    .maybeSingle();
  if (assignmentError) return NextResponse.json({ error: "Unable to verify class assignment." }, { status: 500 });
  if (!assignment) return NextResponse.json({ error: "You are not assigned to this class." }, { status: 403 });

  const termId = String(body.term_id || assignment.term_id || "");
  const attendanceDate = String(body.attendance_date || "");
  const parsedAttendanceDate = new Date(`${attendanceDate}T00:00:00.000Z`);
  if (!termId || !/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate) || !Number.isFinite(parsedAttendanceDate.getTime()) || parsedAttendanceDate.toISOString().slice(0, 10) !== attendanceDate) {
    return NextResponse.json({ error: "A valid term and attendance date are required." }, { status: 400 });
  }

  const { data: term, error: termError } = await admin
    .from("terms")
    .select("id,academic_year_id,starts_on,ends_on")
    .eq("id", termId)
    .eq("school_id", ctx.schoolId)
    .maybeSingle();
  if (termError) return NextResponse.json({ error: "Unable to verify selected term." }, { status: 500 });
  if (!term || term.academic_year_id !== assignment.academic_year_id || (assignment.term_id && assignment.term_id !== termId)) {
    return NextResponse.json({ error: "Selected term does not belong to this assignment's academic year." }, { status: 400 });
  }
  if (attendanceDate < String(term.starts_on) || attendanceDate > String(term.ends_on)) {
    return NextResponse.json({ error: "Attendance date must fall within the selected term." }, { status: 400 });
  }

  const { data: existing, error: existingError } = await admin
    .from("attendance_sessions")
    .select("id")
    .eq("school_id", ctx.schoolId)
    .eq("academic_year_id", assignment.academic_year_id)
    .eq("term_id", termId)
    .eq("class_id", assignment.class_id)
    .eq("attendance_date", attendanceDate)
    .limit(1)
    .maybeSingle();
  if (existingError) return NextResponse.json({ error: "Unable to check existing attendance." }, { status: 500 });
  if (existing) return NextResponse.json({ error: "Attendance has already been submitted for this class on this date." }, { status: 409 });

  const records = Array.isArray(body.records) ? body.records as Record<string, unknown>[] : [];
  if (!records.length || records.length > 500) {
    return NextResponse.json({ error: "Provide between 1 and 500 attendance records." }, { status: 400 });
  }
  const ids = records.map((row) => String(row.student_id || ""));
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    return NextResponse.json({ error: "Attendance must contain unique valid student IDs." }, { status: 400 });
  }

  const { data: enrolled, error: enrollmentError } = await admin
    .from("student_enrollments")
    .select("student_id")
    .eq("school_id", ctx.schoolId)
    .eq("class_id", assignment.class_id)
    .eq("academic_year_id", assignment.academic_year_id)
    .eq("enrollment_status", "active");
  if (enrollmentError) return NextResponse.json({ error: "Unable to load active class enrollments." }, { status: 500 });

  const allowed = new Set((enrolled || []).map((row) => row.student_id));
  if (!allowed.size || records.length !== allowed.size || records.some((row) =>
    !allowed.has(String(row.student_id)) ||
    !["present", "absent", "late", "excused"].includes(String(row.status))
  )) {
    return NextResponse.json({
      error: `Attendance must contain one valid entry for every active student (${records.length}/${allowed.size}).`
    }, { status: 400 });
  }

  const { data: session, error: sessionError } = await admin
    .from("attendance_sessions")
    .insert({
      school_id: ctx.schoolId,
      academic_year_id: assignment.academic_year_id,
      term_id: termId,
      class_id: assignment.class_id,
      attendance_date: attendanceDate,
      recorded_by: ctx.user.id,
      status: "submitted"
    })
    .select("id")
    .single();
  if (sessionError || !session) {
    return NextResponse.json({ error: "Unable to create attendance session. Check for an existing submission." }, { status: 409 });
  }

  const rows = records.map((row) => ({
    school_id: ctx.schoolId,
    attendance_session_id: session.id,
    student_id: String(row.student_id),
    status: String(row.status),
    remark: String(row.remark || "").trim() || null
  }));
  const { error: recordsError } = await admin.from("attendance_records").insert(rows);
  if (recordsError) {
    const cleanup = await admin.from("attendance_sessions").delete().eq("id", session.id).eq("school_id", ctx.schoolId);
    if (cleanup.error) {
      return NextResponse.json({ error: "Attendance record creation failed and the empty session requires reconciliation." }, { status: 500 });
    }
    return NextResponse.json({ error: "Unable to save attendance records." }, { status: 400 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_record_attendance",
    entity_type: "attendance_session",
    entity_id: session.id,
    new_values: {
      academic_year_id: assignment.academic_year_id,
      term_id: termId,
      class_id: assignment.class_id,
      attendance_date: attendanceDate,
      status: "submitted"
    },
    metadata: { students: rows.length }
  });

  if (auditError) {
    const recordCleanup = await admin.from("attendance_records").delete().eq("attendance_session_id", session.id);
    const sessionCleanup = recordCleanup.error
      ? { error: recordCleanup.error }
      : await admin.from("attendance_sessions").delete().eq("id", session.id).eq("school_id", ctx.schoolId);
    if (recordCleanup.error || sessionCleanup.error) {
      return NextResponse.json({ error: "Attendance audit failed and automatic rollback was incomplete. Platform reconciliation is required." }, { status: 500 });
    }
    return NextResponse.json({ error: "Attendance was rolled back because its audit record could not be written." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, session_id: session.id });
}
