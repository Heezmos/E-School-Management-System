import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";

const allowed: Record<string, string[]> = {
  general: ["platform_name", "support_email", "default_country"],
  onboarding: ["school_application_enabled"],
  academics: ["pass_mark", "attendance_risk_threshold"]
};

export async function PATCH(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  }

  const body = await req.json();
  const keys = allowed[body.category];
  if (!keys) return NextResponse.json({ error: "Invalid settings category." }, { status: 400 });

  const admin = createAdminClient();
  for (const key of keys) {
    if (!(key in (body.values || {}))) continue;
    let value: Json = body.values[key] as Json;

    if (key === "pass_mark" || key === "attendance_risk_threshold") {
      const numericValue = Number(value);
      if (!Number.isFinite(numericValue) || numericValue < 0 || numericValue > 100) {
        return NextResponse.json({ error: `Enter a percentage between 0 and 100 for ${key}.` }, { status: 400 });
      }
      value = numericValue;
    } else if (key === "school_application_enabled") {
      value = value === true || value === "true";
    } else {
      value = String(value ?? "").trim();
      if (key === "platform_name" && !value) {
        return NextResponse.json({ error: "Platform name cannot be empty." }, { status: 400 });
      }
      if (key === "support_email" && value && !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(String(value))) {
        return NextResponse.json({ error: "Enter a valid support email address." }, { status: 400 });
      }
    }

    const { data: previous, error: readError } = await admin.from("platform_settings")
      .select("value").eq("setting_key", key).maybeSingle();
    if (readError || !previous) return NextResponse.json({ error: readError?.message || `Setting ${key} was not found.` }, { status: 404 });

    const { error } = await admin.from("platform_settings").update({
      value, updated_by: ctx.user.id, updated_at: new Date().toISOString()
    }).eq("setting_key", key);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const { error: auditError } = await admin.from("audit_logs").insert({
      user_id: ctx.user.id,
      action: "update_platform_setting",
      entity_type: "platform_setting",
      entity_id: key,
      old_values: { value: previous.value },
      new_values: { value },
      metadata: { category: body.category }
    });
    if (auditError) {
      await admin.from("platform_settings").update({ value: previous.value, updated_by: ctx.user.id, updated_at: new Date().toISOString() }).eq("setting_key", key);
      return NextResponse.json({ error: auditError.message }, { status: 400 });
    }
  }

  return NextResponse.json({ ok: true });
}
