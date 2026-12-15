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
  const title = String(body.title || "").trim();
  const startsAt = new Date(body.starts_at);
  const endsAt = body.ends_at ? new Date(body.ends_at) : null;
  if (!title || !body.starts_at || Number.isNaN(startsAt.getTime())) {
    return NextResponse.json({ error: "A valid title and start time are required." }, { status: 400 });
  }
  if (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt)) {
    return NextResponse.json({ error: "The event end time must be after its start time." }, { status: 400 });
  }

  const admin = createAdminClient();
  if (body.academic_year_id) {
    const { data } = await admin.from("academic_years").select("id")
      .eq("id", body.academic_year_id).eq("school_id", ctx.schoolId).maybeSingle();
    if (!data) return NextResponse.json({ error: "Academic year does not belong to this school." }, { status: 400 });
  }
  if (body.term_id) {
    const { data } = await admin.from("terms").select("id,academic_year_id")
      .eq("id", body.term_id).eq("school_id", ctx.schoolId).maybeSingle();
    if (!data || (body.academic_year_id && data.academic_year_id !== body.academic_year_id)) {
      return NextResponse.json({ error: "Term does not belong to the selected school year." }, { status: 400 });
    }
  }
  if (body.class_id) {
    const { data } = await admin.from("classes").select("id")
      .eq("id", body.class_id).eq("school_id", ctx.schoolId).maybeSingle();
    if (!data) return NextResponse.json({ error: "Class does not belong to this school." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: event, error } = await supabase.from("school_calendar_events").insert({
    school_id: ctx.schoolId,
    academic_year_id: body.academic_year_id || null,
    term_id: body.term_id || null,
    title,
    description: String(body.description || "").trim() || null,
    event_type: String(body.event_type || "general"),
    starts_at: startsAt.toISOString(),
    ends_at: endsAt?.toISOString() || null,
    class_id: body.class_id || null,
    created_by: ctx.user.id,
    status: "published"
  }).select("id").single();
  if (error || !event) return NextResponse.json({ error: error?.message || "Unable to create calendar event." }, { status: 400 });
  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId, user_id: ctx.user.id, action: "create_calendar_event",
    entity_type: "school_calendar_event", entity_id: event.id,
    new_values: { title, event_type: String(body.event_type || "general"), starts_at: startsAt.toISOString(), ends_at: endsAt?.toISOString() || null }
  });
  if (auditError) {
    await admin.from("school_calendar_events").delete().eq("id", event.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: auditError.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, id: event.id });
}

export async function DELETE(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const body = await req.json();
  if (!body.id) return NextResponse.json({ error: "Event is required." }, { status: 400 });
  const admin = createAdminClient();
  const { data: event } = await admin.from("school_calendar_events").select("id,title")
    .eq("id", body.id).eq("school_id", ctx.schoolId).maybeSingle();
  if (!event) return NextResponse.json({ error: "Calendar event not found." }, { status: 404 });
  const supabase = await createClient();
  const { error } = await supabase.from("school_calendar_events").delete()
    .eq("id", body.id).eq("school_id", ctx.schoolId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId, user_id: ctx.user.id, action: "delete_calendar_event",
    entity_type: "school_calendar_event", entity_id: event.id,
    old_values: { title: event.title }
  });
  if (auditError) return NextResponse.json({ error: auditError.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
