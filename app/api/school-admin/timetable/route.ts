import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const body = await req.json();
  const day = Number(body.day_of_week);
  const startTime = String(body.start_time || "");
  const endTime = String(body.end_time || "");
  if (!body.academic_year_id || !body.class_id || !body.subject_id || !Number.isInteger(day) || day < 1 || day > 7 || !startTime || !endTime || startTime >= endTime) {
    return NextResponse.json({ error: "Academic year, class, subject, day and valid time range are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: year } = await admin.from("academic_years").select("id")
    .eq("id", body.academic_year_id).eq("school_id", ctx.schoolId).maybeSingle();
  if (!year) return NextResponse.json({ error: "Academic year does not belong to this school." }, { status: 400 });

  const { data: classRow } = await admin.from("classes").select("id")
    .eq("id", body.class_id).eq("school_id", ctx.schoolId).maybeSingle();
  if (!classRow) return NextResponse.json({ error: "Class does not belong to this school." }, { status: 400 });

  const { data: subject } = await admin.from("subjects").select("id")
    .eq("id", body.subject_id).eq("school_id", ctx.schoolId).maybeSingle();
  if (!subject) return NextResponse.json({ error: "Subject does not belong to this school." }, { status: 400 });

  if (body.term_id) {
    const { data: term } = await admin.from("terms").select("id,academic_year_id")
      .eq("id", body.term_id).eq("school_id", ctx.schoolId).maybeSingle();
    if (!term || term.academic_year_id !== body.academic_year_id) {
      return NextResponse.json({ error: "Term does not belong to the selected academic year." }, { status: 400 });
    }
  }
  if (body.teacher_id) {
    const { data: teacher } = await admin.from("teachers").select("id")
      .eq("id", body.teacher_id).eq("school_id", ctx.schoolId).maybeSingle();
    if (!teacher) return NextResponse.json({ error: "Teacher does not belong to this school." }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase.from("class_timetable_entries").insert({
    school_id: ctx.schoolId,
    academic_year_id: body.academic_year_id,
    term_id: body.term_id || null,
    class_id: body.class_id,
    subject_id: body.subject_id,
    teacher_id: body.teacher_id || null,
    day_of_week: day,
    start_time: startTime,
    end_time: endTime,
    room: String(body.room || "").trim() || null,
    created_by: ctx.user.id,
    status: "active"
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const body = await req.json();
  if (!body.id) return NextResponse.json({ error: "Timetable entry is required." }, { status: 400 });
  const supabase = await createClient();
  const { error } = await supabase.from("class_timetable_entries").delete()
    .eq("id", body.id).eq("school_id", ctx.schoolId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
