import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const allowedStatus = new Set(["active", "inactive"]);

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  const action = String(body.action || "");
  const admin = createAdminClient();

  if (action === "create_subject") {
    const row = {
      school_id: ctx.schoolId,
      name: String(body.name || "").trim(),
      code: String(body.code || "").trim() || null,
      description: String(body.description || "").trim().slice(0, 1000) || null,
      status: "active"
    };
    if (!row.name || row.name.length > 120) return NextResponse.json({ error: "A valid subject name is required." }, { status: 400 });
    const { data: created, error } = await admin.from("subjects").insert(row).select("id").single();
    if (error || !created) return NextResponse.json({ error: "Unable to create subject." }, { status: 400 });
    const { error: auditError } = await admin.from("audit_logs").insert({
      school_id: ctx.schoolId, user_id: ctx.user.id, action: "create", entity_type: "subject", entity_id: created.id, new_values: row
    });
    if (auditError) {
      const rollback = await admin.from("subjects").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
      return NextResponse.json({ error: rollback.error ? "Subject audit failed and rollback requires reconciliation." : "Subject was rolled back because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id: created.id });
  }

  if (action === "create_class") {
    const yearId = String(body.academic_year_id || "");
    const levelId = String(body.class_level_id || "") || null;
    const capacity = body.capacity === "" || body.capacity == null ? null : Number(body.capacity);
    const row = {
      school_id: ctx.schoolId,
      academic_year_id: yearId,
      class_level_id: levelId,
      name: String(body.name || "").trim(),
      code: String(body.code || "").trim() || null,
      capacity,
      status: "active"
    };
    if (!row.name || row.name.length > 120 || !yearId ||
        (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 5000))) {
      return NextResponse.json({ error: "Class name, academic year and valid capacity are required." }, { status: 400 });
    }
    const [year, level] = await Promise.all([
      admin.from("academic_years").select("id").eq("id", yearId).eq("school_id", ctx.schoolId).maybeSingle(),
      levelId
        ? admin.from("class_levels").select("id").eq("id", levelId).eq("school_id", ctx.schoolId).maybeSingle()
        : Promise.resolve({ data: { id: null }, error: null })
    ]);
    if (year.error || level.error) return NextResponse.json({ error: "Unable to verify academic year and class level." }, { status: 500 });
    if (!year.data || (levelId && !level.data)) {
      return NextResponse.json({ error: "Selected academic year or class level does not belong to this school." }, { status: 400 });
    }

    const { data: created, error } = await admin.from("classes").insert(row).select("id").single();
    if (error || !created) return NextResponse.json({ error: "Unable to create class." }, { status: 400 });
    const { error: auditError } = await admin.from("audit_logs").insert({
      school_id: ctx.schoolId, user_id: ctx.user.id, action: "create", entity_type: "class", entity_id: created.id, new_values: row
    });
    if (auditError) {
      const rollback = await admin.from("classes").delete().eq("id", created.id).eq("school_id", ctx.schoolId);
      return NextResponse.json({ error: rollback.error ? "Class audit failed and rollback requires reconciliation." : "Class was rolled back because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id: created.id });
  }

  if (action === "toggle_subject" || action === "toggle_class") {
    const id = String(body.id || "");
    const status = String(body.status || "");
    if (!id || !allowedStatus.has(status)) return NextResponse.json({ error: "Valid record and status are required." }, { status: 400 });
    const table = action === "toggle_subject" ? "subjects" : "classes";
    const entityType = action === "toggle_subject" ? "subject" : "class";
    const { data: old, error: readError } = await admin.from(table).select("id,status")
      .eq("id", id).eq("school_id", ctx.schoolId).maybeSingle();
    if (readError) return NextResponse.json({ error: "Unable to load academic record." }, { status: 500 });
    if (!old) return NextResponse.json({ error: `${entityType} not found in this school.` }, { status: 404 });

    const { data: changed, error: updateError } = await admin.from(table).update({ status })
      .eq("id", id).eq("school_id", ctx.schoolId).eq("status", old.status)
      .select("id").maybeSingle();
    if (updateError) return NextResponse.json({ error: "Unable to update academic record status." }, { status: 500 });
    if (!changed) return NextResponse.json({ error: "Academic record changed concurrently. Refresh and retry." }, { status: 409 });

    const { error: auditError } = await admin.from("audit_logs").insert({
      school_id: ctx.schoolId, user_id: ctx.user.id, action: "update", entity_type: entityType,
      entity_id: id, old_values: { status: old.status }, new_values: { status }
    });
    if (auditError) {
      const rollback = await admin.from(table).update({ status: old.status }).eq("id", id).eq("school_id", ctx.schoolId);
      return NextResponse.json({ error: rollback.error ? "Academic status audit failed and rollback requires reconciliation." : "Academic status was restored because audit logging failed." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
