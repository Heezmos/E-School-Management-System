import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const PUBLIC_ACTIONS = new Set(["login_failed"]);
const AUTH_ACTIONS = new Set(["login_success","logout","password_changed","access_activity"]);

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  if (!PUBLIC_ACTIONS.has(action) && !AUTH_ACTIONS.has(action)) {
    return NextResponse.json({ error: "Unsupported security event." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && !PUBLIC_ACTIONS.has(action)) {
    return NextResponse.json({ error: "Unauthorized security event." }, { status: 401 });
  }

  let schoolId: string | null = null;
  let actorRole: string | null = null;
  if (user) {
    const { data: roles } = await supabase
      .from("user_school_roles")
      .select("school_id,role,created_at")
      .eq("user_id", user.id)
      .eq("is_active", true);
    const activeRoles = roles || [];
    const schoolIds = [...new Set(activeRoles.map((r: any) => r.school_id).filter(Boolean))];
    schoolId = schoolIds.length === 1 ? schoolIds[0] : null;
    actorRole = activeRoles[0]?.role || null;
  }

  const forwarded = request.headers.get("x-forwarded-for") || "";
  const ip = forwarded.split(",")[0]?.trim() || request.headers.get("x-real-ip") || null;
  const agent = (request.headers.get("user-agent") || "").slice(0, 500);
  const route = typeof body.route === "string"
    ? body.route.split("?")[0].split("#")[0].slice(0, 500)
    : null;
  // Never persist a caller-supplied email for an authenticated event. Use the
  // authenticated identity; public failed-login attempts remain intentionally
  // unattributed to a user account.
  const email = String(user?.email || (PUBLIC_ACTIONS.has(action) ? body.email : "") || "")
    .trim().toLowerCase().slice(0, 320) || null;

  const actorType =
    actorRole === "student" || actorRole === "parent"
      ? "end_user"
      : ["super_admin", "school_admin", "teacher"].includes(actorRole || "")
        ? "staff"
        : "unknown";
  const eventType =
    action === "login_success" ? "access.login"
      : action === "logout" ? "access.logout"
        : action === "login_failed" ? "access.denied"
          : action === "password_changed" ? "access.security_alert"
            : "access.activity";

  const admin = createAdminClient() as any;
  const { error: outboxError } = await admin.from("dvl_reporting_outbox").insert({
    event_id: randomUUID(),
    event_type: eventType,
    schema_version: 1,
    occurred_at: new Date().toISOString(),
    payload: {
      actor_id: user?.id || null,
      actor_type: actorType,
      actor_role: actorRole,
      route,
      ip_address: ip,
      user_agent: agent,
      platform: "web",
      source_component: "e_school_web"
    },
    delivery_status: "pending"
  });
  if (outboxError) {
    console.error("E-School access activity could not be queued for DVL Executive Hub.", outboxError);
    return NextResponse.json({ error: "Unable to queue central access activity." }, { status: 500 });
  }

  if (action !== "access_activity") {
    const { error } = await admin.from("audit_logs").insert({
      school_id: schoolId,
      user_id: user?.id || null,
      action,
      entity_type: "authentication",
      entity_id: user?.id || null,
      new_values: { email, ip_address: ip, user_agent: agent, source: "e_school_web" },
      reason: "Automatically recorded authentication security event"
    });
    if (error) {
      console.error("E-School local security audit could not be saved.", error);
      return NextResponse.json({ error: "Unable to record security event." }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true, queuedForExecutiveAudit: true }, { status: 202 });
}
