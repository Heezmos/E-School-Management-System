import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const allowed: Record<string, string[]> = {
  general: ["platform_name", "support_email", "default_country"],
  onboarding: ["school_application_enabled", "require_application_approval"],
  subscriptions: ["default_trial_days", "subscription_grace_days"],
  academics: ["pass_mark", "attendance_risk_threshold", "assessment_reminder_days", "require_result_approval"],
  security: ["session_timeout_minutes", "force_first_login_password_change", "maintenance_mode"],
  notifications: ["email_notifications"],
  support: ["support_sla_hours"]
};

const numericBounds: Record<string, [number, number]> = {
  default_trial_days: [0, 365],
  subscription_grace_days: [0, 180],
  pass_mark: [0, 100],
  attendance_risk_threshold: [0, 100],
  session_timeout_minutes: [1, 1440],
  support_sla_hours: [1, 720]
};
const booleanKeys = new Set([
  "school_application_enabled", "require_application_approval", "require_result_approval",
  "force_first_login_password_change", "maintenance_mode", "email_notifications"
]);

function validateValue(key: string, raw: unknown): { ok: true; value: unknown } | { ok: false } {
  if (key in numericBounds) {
    const value = Number(raw);
    const [min, max] = numericBounds[key];
    return Number.isFinite(value) && value >= min && value <= max ? { ok: true, value } : { ok: false };
  }
  if (booleanKeys.has(key)) {
    if (typeof raw !== "boolean" && raw !== "true" && raw !== "false") return { ok: false };
    return { ok: true, value: raw === true || raw === "true" };
  }
  if (key === "assessment_reminder_days") {
    const values = (Array.isArray(raw) ? raw : String(raw || "").split(","))
      .map((item) => Number(String(item).trim()));
    if (!values.length || values.some((day) => !Number.isInteger(day) || day < 0 || day > 365)) return { ok: false };
    return { ok: true, value: [...new Set(values)].sort((a, b) => b - a) };
  }
  if (key === "support_email") {
    const value = String(raw || "").trim().toLowerCase();
    return /^\S+@\S+\.\S+$/.test(value) && value.length <= 254 ? { ok: true, value } : { ok: false };
  }
  if (key === "platform_name" || key === "default_country") {
    const value = String(raw || "").trim();
    return value.length > 0 && value.length <= 120 ? { ok: true, value } : { ok: false };
  }
  return { ok: false };
}

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") {
    return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > 12_000) {
    return NextResponse.json({ error: "Settings payload is too large." }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const category = String(body.category || "");
  const values = body.values && typeof body.values === "object" && !Array.isArray(body.values)
    ? body.values as Record<string, unknown>
    : null;
  if (!allowed[category] || !values) {
    return NextResponse.json({ error: "Invalid settings category or values." }, { status: 400 });
  }

  const updates: Array<{ key: string; value: unknown }> = [];
  for (const key of allowed[category]) {
    if (!(key in values)) continue;
    const parsed = validateValue(key, values[key]);
    if (!parsed.ok) return NextResponse.json({ error: `Invalid value for ${key}.` }, { status: 400 });
    updates.push({ key, value: parsed.value });
  }
  if (!updates.length) return NextResponse.json({ error: "No supported settings were supplied." }, { status: 400 });

  const supabase = createAdminClient();
  const keys = updates.map((item) => item.key);
  const { data: previous, error: readError } = await supabase.from("platform_settings")
    .select("setting_key,value,updated_by,updated_at")
    .in("setting_key", keys);
  if (readError) return NextResponse.json({ error: "Unable to load current platform settings." }, { status: 500 });

  const oldByKey = new Map((previous || []).map((row) => [row.setting_key, row]));
  const existed = new Set((previous || []).map((row) => row.setting_key));
  const applied: string[] = [];
  const rollback = async () => {
    let failed = false;
    for (const key of [...applied].reverse()) {
      const oldRow = oldByKey.get(key);
      const result = existed.has(key)
        ? await supabase.from("platform_settings").update({ value: oldRow?.value, updated_by: oldRow?.updated_by ?? null, updated_at: oldRow?.updated_at }).eq("setting_key", key)
        : await supabase.from("platform_settings").delete().eq("setting_key", key);
      if (result.error) failed = true;
    }
    return failed;
  };

  for (const item of updates) {
    if (existed.has(item.key)) {
      const { data, error } = await supabase.from("platform_settings")
        .update({ value: item.value, updated_by: ctx.user.id, updated_at: new Date().toISOString() })
        .eq("setting_key", item.key)
        .select("setting_key")
        .maybeSingle();
      if (error || !data) {
        const rollbackFailed = await rollback();
        return NextResponse.json({ error: rollbackFailed ? "Settings update failed and rollback requires reconciliation." : "Unable to update platform settings; prior changes were rolled back." }, { status: 500 });
      }
    } else {
      const { error } = await supabase.from("platform_settings").insert({
        setting_key: item.key, value: item.value, updated_by: ctx.user.id, updated_at: new Date().toISOString()
      });
      if (error) {
        const rollbackFailed = await rollback();
        return NextResponse.json({ error: rollbackFailed ? "Settings update failed and rollback requires reconciliation." : "Unable to create platform setting; prior changes were rolled back." }, { status: 500 });
      }
    }
    applied.push(item.key);
  }

  if (updates.some((item) => item.key === "assessment_reminder_days")) {
    const { error } = await supabase.rpc("refresh_assessment_reminders");
    if (error) {
      const rollbackFailed = await rollback();
      return NextResponse.json({ error: rollbackFailed ? "Settings were saved but reminder refresh and rollback both failed. Reconciliation is required." : "Reminder refresh failed; settings were rolled back." }, { status: 500 });
    }
  }

  const { error: auditError } = await supabase.from("audit_logs").insert({
    user_id: ctx.user.id,
    action: "platform_settings_updated",
    entity_type: "platform_settings",
    new_values: Object.fromEntries(updates.map((item) => [item.key, item.value])),
    old_values: Object.fromEntries(updates.map((item) => [item.key, oldByKey.get(item.key)?.value ?? null])),
    reason: `Super Admin updated ${category} settings`
  });
  if (auditError) {
    const rollbackFailed = await rollback();
    return NextResponse.json({ error: rollbackFailed ? "Settings audit failed and rollback requires reconciliation." : "Settings were rolled back because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
