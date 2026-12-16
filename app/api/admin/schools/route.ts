import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: roles, error: roleError } = await supabase.from("user_school_roles")
    .select("role,school_id").eq("user_id", user.id).eq("is_active", true);
  if (roleError) return NextResponse.json({ error: "Unable to verify administrator permissions." }, { status: 500 });
  if (!(roles ?? []).some((item) => item.role === "super_admin" && item.school_id === null)) {
    return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const name = String(body.name || "").trim();
  const schoolCode = String(body.school_code || "").trim().toUpperCase();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const address = String(body.address || "").trim();
  const city = String(body.city || "").trim();
  const country = String(body.country || "Sierra Leone").trim();
  if (!name || !schoolCode) return NextResponse.json({ error: "School name and school code are required." }, { status: 400 });
  if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(schoolCode)) return NextResponse.json({ error: "School code must be 2–20 characters using letters, numbers or hyphens." }, { status: 400 });

  const admin = createAdminClient();
  const slug = `${slugify(name)}-${schoolCode.toLowerCase()}`;
  const { data: school, error } = await admin.from("schools").insert({
    name, slug, school_code: schoolCode, email: email || null, phone: phone || null,
    address: address || null, city: city || null, country, status: "pending"
  }).select("id,name,school_code,status").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: school.id, actor_id: user.id, action: "create", entity_type: "school",
    entity_id: school.id, metadata: { name, school_code: schoolCode },
    new_values: { name, school_code: schoolCode, status: "pending" }
  });
  if (auditError) {
    await admin.from("schools").delete().eq("id", school.id);
    return NextResponse.json({ error: "School was not created because its audit record could not be saved." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, school });
}
