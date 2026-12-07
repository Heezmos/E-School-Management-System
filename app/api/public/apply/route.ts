import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 16_000) {
      return NextResponse.json({ error: "Application details exceed the allowed request size." }, { status: 413 });
    }
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid request body");
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const school_name = String(body.school_name || "").trim();
  const contact_name = String(body.contact_name || "").trim();
  const contact_email = String(body.contact_email || "").trim().toLowerCase();
  const contact_phone = String(body.contact_phone || "").trim();
  const school_code = String(body.school_code || "").trim().toUpperCase();
  const address = String(body.address || "").trim();
  const city = String(body.city || "").trim();
  const country = String(body.country || "Sierra Leone").trim() || "Sierra Leone";
  const notes = String(body.notes || "").trim();

  if (!school_name || !contact_name || !contact_email) {
    return NextResponse.json({ error: "School name, contact name and email are required." }, { status: 400 });
  }
  if (!/^\S+@\S+\.\S+$/.test(contact_email)) {
    return NextResponse.json({ error: "Enter a valid contact email." }, { status: 400 });
  }
  if (
    school_name.length > 180 ||
    contact_name.length > 140 ||
    contact_email.length > 254 ||
    contact_phone.length > 60 ||
    address.length > 300 ||
    city.length > 100 ||
    country.length > 100 ||
    notes.length > 2500
  ) {
    return NextResponse.json({ error: "One or more application fields are too long." }, { status: 400 });
  }

  const admin = createAdminClient();
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim();
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!ip || ip.length > 128 || !secret) {
    return NextResponse.json({ error: "Application protection is unavailable." }, { status: 503 });
  }
  const bucketKey = createHmac("sha256", secret).update(`public-school-application:${ip}`).digest("hex");
  const { data: allowed, error: rateLimitError } = await admin
    .schema("eschool")
    .rpc("consume_api_rate_limit", {
      p_bucket_key: bucketKey,
      p_limit: 3,
      p_window_seconds: 3600
    });
  if (rateLimitError || typeof allowed !== "boolean") {
    return NextResponse.json({ error: "Application protection is unavailable." }, { status: 503 });
  }
  if (!allowed) {
    return NextResponse.json({ error: "Too many applications from this network. Try again later." }, {
      status: 429,
      headers: { "Retry-After": "3600" }
    });
  }

  const { data: setting, error: settingError } = await admin
    .from("platform_settings")
    .select("value")
    .eq("setting_key", "school_application_enabled")
    .maybeSingle();

  if (settingError) {
    return NextResponse.json({ error: "Unable to verify whether school applications are open." }, { status: 500 });
  }
  if (setting?.value === false) {
    return NextResponse.json({ error: "School applications are temporarily closed. Please contact E-School support." }, { status: 403 });
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: duplicate, error: duplicateError } = await admin
    .from("school_applications")
    .select("id")
    .eq("contact_email", contact_email)
    .eq("school_name", school_name)
    .gte("created_at", since)
    .limit(1)
    .maybeSingle();

  if (duplicateError) {
    return NextResponse.json({ error: "Unable to verify whether this application was already submitted." }, { status: 500 });
  }
  if (duplicate) {
    return NextResponse.json({ error: "An application for this school and contact email was already submitted recently." }, { status: 409 });
  }

  const applicationPayload = {
    school_name,
    school_code: school_code || null,
    contact_name,
    contact_email,
    contact_phone: contact_phone || null,
    address: address || null,
    city: city || null,
    country,
    notes: notes || null,
    status: "pending"
  };
  const { data: created, error: insertError } = await admin.from("school_applications")
    .insert(applicationPayload)
    .select("id")
    .single();

  if (insertError || !created) {
    return NextResponse.json({ error: "We could not submit your application. Please try again." }, { status: 400 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: null,
    action: "public_school_application_submitted",
    entity_type: "school_application",
    entity_id: created.id,
    new_values: { school_name, contact_email, country },
    reason: "Public school application submitted through E-School website"
  });
  if (auditError) {
    const rollback = await admin.from("school_applications").delete().eq("id", created.id);
    return NextResponse.json({
      error: rollback.error
        ? "Application audit failed and rollback requires reconciliation."
        : "Application was removed because audit logging failed."
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
