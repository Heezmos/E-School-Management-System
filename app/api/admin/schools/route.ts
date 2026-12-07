import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const name = String(body.name || "").trim();
  const schoolCode = String(body.school_code || "").trim().toUpperCase();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const address = String(body.address || "").trim();
  const city = String(body.city || "").trim();
  const country = String(body.country || "Sierra Leone").trim();

  if (!name || name.length > 180 || !schoolCode || schoolCode.length > 30) {
    return NextResponse.json({ error: "A valid school name and school code are required." }, { status: 400 });
  }
  if (email && (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254)) {
    return NextResponse.json({ error: "Enter a valid school email." }, { status: 400 });
  }
  if (phone.length > 60 || address.length > 300 || city.length > 100 || country.length > 100) {
    return NextResponse.json({ error: "One or more school fields are too long." }, { status: 400 });
  }

  const admin = createAdminClient();
  const slug = `${slugify(name)}-${schoolCode.toLowerCase()}`;
  const payload = {
    name,
    slug,
    school_code: schoolCode,
    email: email || null,
    phone: phone || null,
    address: address || null,
    city: city || null,
    country: country || "Sierra Leone",
    status: "active"
  };
  const { data: school, error } = await admin.from("schools").insert(payload)
    .select("id,name,school_code,status")
    .single();
  if (error || !school) return NextResponse.json({ error: "Unable to create school." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: ctx.user.id,
    action: "create_school",
    entity_type: "school",
    entity_id: school.id,
    new_values: payload,
    reason: "Super Admin created school"
  });
  if (auditError) {
    const rollback = await admin.from("schools").delete().eq("id", school.id);
    return NextResponse.json({ error: rollback.error ? "School audit failed and rollback requires reconciliation." : "School was removed because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, school });
}
