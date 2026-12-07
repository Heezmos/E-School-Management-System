import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const body = await req.json();
  const title = String(body.title || "").trim();
  const startsAt = String(body.starts_at || "");
  const endsAt = String(body.ends_at || "") || null;
  const academicYearId = String(body.academic_year_id || "") || null;
  const termId = String(body.term_id || "") || null;
  const classId = String(body.class_id || "") || null;

  if (!title || !startsAt) {
    return NextResponse.json({ error: "Title and start time are required." }, { status: 400 });
  }
  const startDate = new Date(startsAt);
  const endDate = endsAt ? new Date(endsAt) : null;
  if (Number.isNaN(startDate.getTime()) || (endDate && (Number.isNaN(endDate.getTime()) || endDate <= startDate))) {
    return NextResponse.json({ error: "Enter a valid event date range." }, { status: 400 });
  }

  const supabase = await createClient();
  const [year, term, klass] = await Promise.all([
    academicYearId
      ? supabase.from("academic_years").select("id").eq("id", academicYearId).eq("school_id", ctx.schoolId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    termId
      ? supabase.from("terms").select("id,academic_year_id").eq("id", termId).eq("school_id", ctx.schoolId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    classId
      ? supabase.from("classes").select("id,academic_year_id").eq("id", classId).eq("school_id", ctx.schoolId).maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ]);

  if (year.error || term.error || klass.error) {
    return NextResponse.json({ error: "Unable to validate the selected calendar records." }, { status: 400 });
  }
  if (academicYearId && !year.data) {
    return NextResponse.json({ error: "The selected academic year does not belong to this school." }, { status: 400 });
  }
  if (termId && (!term.data || (academicYearId && term.data.academic_year_id !== academicYearId))) {
    return NextResponse.json({ error: "The selected term does not belong to the selected academic year and school." }, { status: 400 });
  }
  if (classId && (!klass.data || (academicYearId && klass.data.academic_year_id !== academicYearId))) {
    return NextResponse.json({ error: "The selected class does not belong to the selected academic year and school." }, { status: 400 });
  }

  const { error } = await supabase.from("school_calendar_events").insert({
    school_id: ctx.schoolId,
    academic_year_id: academicYearId,
    term_id: termId,
    title,
    description: String(body.description || "").trim() || null,
    event_type: body.event_type || "general",
    starts_at: startDate.toISOString(),
    ends_at: endDate?.toISOString() || null,
    class_id: classId,
    created_by: ctx.user.id,
    status: "published"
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
  const supabase = await createClient();
  const { error } = await supabase.from("school_calendar_events").delete().eq("id", body.id).eq("school_id", ctx.schoolId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
