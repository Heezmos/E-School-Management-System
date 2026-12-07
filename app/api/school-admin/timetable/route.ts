import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  const academicYearId = String(body.academic_year_id || "");
  const classId = String(body.class_id || "");
  const subjectId = String(body.subject_id || "");
  const termId = String(body.term_id || "") || null;
  const teacherId = String(body.teacher_id || "") || null;
  const dayOfWeek = Number(body.day_of_week);
  const startTime = String(body.start_time || "");
  const endTime = String(body.end_time || "");

  if (!academicYearId || !classId || !subjectId || !body.day_of_week || !startTime || !endTime) {
    return NextResponse.json({ error: "Academic year, class, subject, day and times are required." }, { status: 400 });
  }
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
    return NextResponse.json({ error: "Day of week must be between 1 and 7." }, { status: 400 });
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) || startTime >= endTime) {
    return NextResponse.json({ error: "Enter a valid lesson time range; the end time must be after the start time." }, { status: 400 });
  }

  const supabase = createAdminClient();
  const [year, klass, subject, term, teacher] = await Promise.all([
    supabase.from("academic_years").select("id").eq("id", academicYearId).eq("school_id", ctx.schoolId).maybeSingle(),
    supabase.from("classes").select("id,academic_year_id,status").eq("id", classId).eq("school_id", ctx.schoolId).maybeSingle(),
    supabase.from("subjects").select("id,status").eq("id", subjectId).eq("school_id", ctx.schoolId).maybeSingle(),
    termId
      ? supabase.from("terms").select("id,academic_year_id").eq("id", termId).eq("school_id", ctx.schoolId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    teacherId
      ? supabase.from("teachers").select("id").eq("id", teacherId).eq("school_id", ctx.schoolId).maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ]);

  if (year.error || klass.error || subject.error || term.error || teacher.error) {
    return NextResponse.json({ error: "Unable to validate the selected timetable records." }, { status: 400 });
  }
  if (!year.data || !klass.data || !subject.data || klass.data.academic_year_id !== academicYearId) {
    return NextResponse.json({ error: "The selected year, class or subject does not belong to this school or academic year." }, { status: 400 });
  }
  if (klass.data.status !== "active" || subject.data.status !== "active") {
    return NextResponse.json({ error: "Only active classes and subjects can be scheduled." }, { status: 400 });
  }
  if (termId && (!term.data || term.data.academic_year_id !== academicYearId)) {
    return NextResponse.json({ error: "The selected term does not belong to the selected academic year." }, { status: 400 });
  }
  if (teacherId && !teacher.data) {
    return NextResponse.json({ error: "The selected teacher does not belong to this school." }, { status: 400 });
  }

  const payload = {
    school_id: ctx.schoolId,
    academic_year_id: academicYearId,
    term_id: termId,
    class_id: classId,
    subject_id: subjectId,
    teacher_id: teacherId,
    day_of_week: dayOfWeek,
    start_time: startTime,
    end_time: endTime,
    room: String(body.room || "").trim() || null,
    created_by: ctx.user.id,
    status: "active"
  };
  const { data: created, error } = await supabase.from("class_timetable_entries").insert(payload).select("id").single();
  if (error || !created) return NextResponse.json({ error: "Unable to create timetable entry." }, { status: 400 });
  const { error: auditError } = await supabase.from("audit_logs").insert({ school_id: ctx.schoolId, user_id: ctx.user.id, action: "class_timetable_entry_created", entity_type: "class_timetable_entry", entity_id: created.id, new_values: payload });
  if (auditError) {
    const rollback = await supabase.from("class_timetable_entries").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: rollback.error ? "Timetable audit failed and rollback requires reconciliation." : "Timetable entry was rolled back because audit logging failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: created.id });
}

export async function DELETE(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || !body.id) return NextResponse.json({ error: "Timetable entry id is required." }, { status: 400 });
  const supabase = await createAdminClient();
  const { data: existing, error: readError } = await supabase.from("class_timetable_entries").select("*").eq("id", body.id).eq("school_id", ctx.schoolId).maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load timetable entry." }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "Timetable entry not found." }, { status: 404 });
  const { error } = await supabase.from("class_timetable_entries").delete().eq("id", body.id).eq("school_id", ctx.schoolId);
  if (error) return NextResponse.json({ error: "Unable to delete timetable entry." }, { status: 400 });
  const { error: auditError } = await supabase.from("audit_logs").insert({ school_id: ctx.schoolId, user_id: ctx.user.id, action: "class_timetable_entry_deleted", entity_type: "class_timetable_entry", entity_id: body.id, old_values: existing });
  if (auditError) {
    const restore = await supabase.from("class_timetable_entries").insert(existing);
    return NextResponse.json({ error: restore.error ? "Timetable audit failed and restoration requires reconciliation." : "Timetable entry was restored because audit logging failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
