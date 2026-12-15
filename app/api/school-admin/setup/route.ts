import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const isCalendarDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const validDateRange = (start: unknown, end: unknown) =>
  isCalendarDate(start) && isCalendarDate(end) && start <= end;

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > 12_000) {
    return NextResponse.json({ error: "Setup payload is too large." }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const audit = async (action: string, entityType: string, entityId: string, oldValues: unknown, newValues: unknown) =>
    admin.from("audit_logs").insert({
      school_id: ctx.schoolId,
      user_id: ctx.user.id,
      action,
      entity_type: entityType,
      entity_id: entityId,
      old_values: oldValues ?? null,
      new_values: newValues ?? null
    });

  if (body.action === "update_school") {
    const patch = {
      email: String(body.email || "").trim() || null,
      phone: String(body.phone || "").trim() || null,
      address: String(body.address || "").trim() || null,
      city: String(body.city || "").trim() || null,
      country: String(body.country || "Sierra Leone").trim()
    };
    if (patch.email && !/^\S+@\S+\.\S+$/.test(patch.email)) {
      return NextResponse.json({ error: "Enter a valid school email." }, { status: 400 });
    }
    const { data: old, error: readError } = await admin
      .from("schools")
      .select("email,phone,address,city,country")
      .eq("id", ctx.schoolId)
      .maybeSingle();
    if (readError || !old) return NextResponse.json({ error: "Unable to load school settings." }, { status: 500 });
    const { error: updateError } = await admin.from("schools").update(patch).eq("id", ctx.schoolId);
    if (updateError) return NextResponse.json({ error: "Unable to update school settings." }, { status: 500 });
    const { error: auditError } = await audit("update", "school", ctx.schoolId, old, patch);
    if (auditError) {
      const restore = await admin.from("schools")
        .update(old)
        .eq("id", ctx.schoolId);
      return NextResponse.json({
        error: restore.error
          ? "School settings audit failed and the previous profile could not be restored. Reconciliation is required."
          : "School settings were restored because audit logging failed."
      }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "create_year") {
    const row = {
      school_id: ctx.schoolId,
      name: String(body.name || "").trim(),
      start_date: body.start_date,
      end_date: body.end_date,
      starts_on: body.start_date,
      ends_on: body.end_date,
      status: String(body.status || "upcoming"),
      is_current: Boolean(body.is_current)
    };
    if (!row.name || row.name.length > 100 || !validDateRange(row.start_date, row.end_date)) {
      return NextResponse.json({ error: "Academic year requires a name and a valid start/end date range." }, { status: 400 });
    }
    if (!["upcoming", "active", "completed"].includes(row.status)) {
      return NextResponse.json({ error: "Invalid academic year status." }, { status: 400 });
    }

    let previousCurrent: { id: string } | null = null;
    if (row.is_current) {
      row.status = "active";
      const { data, error } = await admin.from("academic_years").select("id").eq("school_id", ctx.schoolId).eq("is_current", true).maybeSingle();
      if (error) return NextResponse.json({ error: "Unable to verify the current academic year." }, { status: 500 });
      previousCurrent = data;
      if (previousCurrent) {
        const { error: unsetError } = await admin.from("academic_years").update({ is_current: false }).eq("id", previousCurrent.id).eq("school_id", ctx.schoolId);
        if (unsetError) return NextResponse.json({ error: "Unable to change the current academic year." }, { status: 500 });
      }
    }

    const { data, error } = await admin.from("academic_years").insert(row).select("id").single();
    if (error || !data) {
      if (previousCurrent) {
        const restore = await admin.from("academic_years").update({ is_current: true }).eq("id", previousCurrent.id).eq("school_id", ctx.schoolId);
        if (restore.error) return NextResponse.json({ error: "Academic year creation failed and the previous current year could not be restored. Reconciliation is required." }, { status: 500 });
      }
      return NextResponse.json({ error: "Unable to create academic year." }, { status: 400 });
    }
    const { error: auditError } = await audit("create", "academic_year", data.id, null, row);
    if (auditError) {
      const remove = await admin.from("academic_years").delete().eq("id", data.id).eq("school_id", ctx.schoolId);
      const restore = previousCurrent
        ? await admin.from("academic_years").update({ is_current: true }).eq("id", previousCurrent.id).eq("school_id", ctx.schoolId)
        : { error: null };
      if (remove.error || restore.error) {
        return NextResponse.json({ error: "Academic year audit failed and automatic rollback was incomplete. Reconciliation is required." }, { status: 500 });
      }
      return NextResponse.json({ error: "Academic year was rolled back because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id: data.id });
  }

  if (body.action === "create_term") {
    const yearId = String(body.academic_year_id || "");
    const row = {
      school_id: ctx.schoolId,
      academic_year_id: yearId,
      name: String(body.name || "").trim(),
      sequence_number: Number(body.sequence_number || 1),
      start_date: body.start_date,
      end_date: body.end_date,
      starts_on: body.start_date,
      ends_on: body.end_date,
      status: String(body.status || "upcoming")
    };
    if (!yearId || !row.name || row.name.length > 100 ||
        !validDateRange(row.start_date, row.end_date) ||
        !Number.isInteger(row.sequence_number) || row.sequence_number < 1 ||
        !["upcoming", "active", "completed"].includes(row.status)) {
      return NextResponse.json({ error: "Term details are incomplete or invalid." }, { status: 400 });
    }
    const { data: year, error: yearError } = await admin.from("academic_years")
      .select("id,starts_on,ends_on").eq("id", yearId).eq("school_id", ctx.schoolId).maybeSingle();
    if (yearError) return NextResponse.json({ error: "Unable to verify selected academic year." }, { status: 500 });
    if (!year) return NextResponse.json({ error: "Selected academic year does not belong to this school." }, { status: 400 });
    if (String(row.start_date) < String(year.starts_on) || String(row.end_date) > String(year.ends_on)) {
      return NextResponse.json({ error: "Term dates must fall within the selected academic year." }, { status: 400 });
    }
    const { data, error } = await admin.from("terms").insert(row).select("id").single();
    if (error || !data) return NextResponse.json({ error: "Unable to create term." }, { status: 400 });
    const { error: auditError } = await audit("create", "term", data.id, null, row);
    if (auditError) {
      const rollback = await admin.from("terms").delete().eq("id", data.id).eq("school_id", ctx.schoolId);
      return NextResponse.json({ error: rollback.error ? "Term audit failed and rollback requires reconciliation." : "Term was rolled back because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id: data.id });
  }

  if (body.action === "create_level") {
    const row = {
      school_id: ctx.schoolId,
      name: String(body.name || "").trim(),
      code: String(body.code || "").trim() || null,
      sequence_number: Number(body.sequence_number || 1)
    };
    if (!row.name || row.name.length > 100 || !Number.isInteger(row.sequence_number) || row.sequence_number < 1) {
      return NextResponse.json({ error: "Class level name and a valid sequence are required." }, { status: 400 });
    }
    const { data, error } = await admin.from("class_levels").insert(row).select("id").single();
    if (error || !data) return NextResponse.json({ error: "Unable to create class level." }, { status: 400 });
    const { error: auditError } = await audit("create", "class_level", data.id, null, row);
    if (auditError) {
      const rollback = await admin.from("class_levels").delete().eq("id", data.id).eq("school_id", ctx.schoolId);
      return NextResponse.json({ error: rollback.error ? "Class-level audit failed and rollback requires reconciliation." : "Class level was rolled back because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id: data.id });
  }

  return NextResponse.json({ error: "Unsupported setup action." }, { status: 400 });
}
