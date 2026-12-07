import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: Request) {
  const { user } = await requireUser();
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > 8_000) {
    return NextResponse.json({ error: "Profile request is too large." }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const first_name = String(body.first_name || "").trim();
  const last_name = String(body.last_name || "").trim();
  const phone = String(body.phone || "").trim();
  if (!first_name || !last_name) {
    return NextResponse.json({ error: "First and last name are required." }, { status: 400 });
  }
  if (first_name.length > 100 || last_name.length > 100 || phone.length > 50) {
    return NextResponse.json({ error: "Profile value is too long." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: old, error: readError } = await admin.from("profiles")
    .select("first_name,last_name,phone,updated_at")
    .eq("id", user.id)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load your profile." }, { status: 500 });
  if (!old) return NextResponse.json({ error: "Profile not found." }, { status: 404 });

  const next = { first_name, last_name, phone: phone || null, updated_at: new Date().toISOString() };
  const { error: updateError } = await admin.from("profiles")
    .update(next)
    .eq("id", user.id);
  if (updateError) return NextResponse.json({ error: "Unable to update your profile." }, { status: 500 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: user.id,
    action: "account_profile_updated",
    entity_type: "profile",
    entity_id: user.id,
    old_values: old,
    new_values: { first_name, last_name, phone: phone || null }
  });
  if (auditError) {
    const restore = await admin.from("profiles").update(old).eq("id", user.id);
    return NextResponse.json({
      error: restore.error
        ? "Profile audit failed and your previous profile could not be restored. Reconciliation is required."
        : "Profile changes were rolled back because audit logging failed."
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
