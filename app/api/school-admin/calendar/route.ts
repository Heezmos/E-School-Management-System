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

  const supabase = createAdminClient();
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

  const payload = {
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
  };
  const { data: created, error } = await supabase.from("school_calendar_events").insert(payload).select("id").single();
  if (error || !created) return NextResponse.json({ error: "Unable to create calendar event." }, { status: 400 });
  const { error: auditError } = await supabase.from("audit_logs").insert({ school_id: ctx.schoolId, user_id: ctx.user.id, action: "school_calendar_event_created", entity_type: "school_calendar_event", entity_id: created.id, new_values: payload });
  if (auditError) {
    const rollback = await supabase.from("school_calendar_events").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: rollback.error ? "Calendar event audit failed and rollback requires reconciliation." : "Calendar event was rolled back because audit logging failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: created.id });
}

export async function DELETE(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || !body.id) return NextResponse.json({ error: "Calendar event id is required." }, { status: 400 });
  const supabase = await createAdminClient();
  const { data: existing, error: readError } = await supabase.from("school_calendar_events").select("*").eq("id", body.id).eq("school_id", ctx.schoolId).maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load calendar event." }, { status: 500 });
  if (!existing) return NextResponse.json({ error: "Calendar event not found." }, { status: 404 });
  const { error } = await supabase.from("school_calendar_events").delete().eq("id", body.id).eq("school_id", ctx.schoolId);
  if (error) return NextResponse.json({ error: "Unable to delete calendar event." }, { status: 400 });
  const { error: auditError } = await supabase.from("audit_logs").insert({ school_id: ctx.schoolId, user_id: ctx.user.id, action: "school_calendar_event_deleted", entity_type: "school_calendar_event", entity_id: body.id, old_values: existing });
  if (auditError) {
    const restore = await supabase.from("school_calendar_events").insert(existing);
    return NextResponse.json({ error: restore.error ? "Calendar event audit failed and restoration requires reconciliation." : "Calendar event was restored because audit logging failed." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
