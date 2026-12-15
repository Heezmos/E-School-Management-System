import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveAnnouncementRecipients } from "@/lib/announcementRecipients";

const ALLOWED_ROLES = new Set(["school_admin", "teacher", "parent", "student"]);

export async function POST(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const input = await req.json();
  const title = String(input.title || "").trim();
  const message = String(input.message || "").trim();
  const scope = String(input.audience_scope || "school");
  const roles = Array.isArray(input.audience_roles)
    ? input.audience_roles.map((role: unknown) => String(role)).filter((role: string) => ALLOWED_ROLES.has(role))
    : [];
  const priority = ["normal", "important", "urgent"].includes(input.priority) ? input.priority : "normal";

  if (!title || !message) return NextResponse.json({ error: "Title and message are required." }, { status: 400 });
  if (!["school", "roles", "class"].includes(scope)) return NextResponse.json({ error: "Invalid audience." }, { status: 400 });
  if (scope === "roles" && !roles.length) return NextResponse.json({ error: "Choose at least one valid recipient role." }, { status: 400 });
  if (scope === "class" && !input.class_id) return NextResponse.json({ error: "Select a class." }, { status: 400 });

  const admin = createAdminClient();
  if (scope === "class") {
    const { data: targetClass } = await admin.from("classes")
      .select("id").eq("id", input.class_id).eq("school_id", ctx.schoolId).maybeSingle();
    if (!targetClass) return NextResponse.json({ error: "Selected class does not belong to this school." }, { status: 400 });
  }

  const expiresAt = input.expires_at ? new Date(input.expires_at) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) return NextResponse.json({ error: "Invalid expiry date." }, { status: 400 });
  const recipients = [...new Set(await resolveAnnouncementRecipients(ctx.schoolId, scope, roles, scope === "class" ? input.class_id : null))];
  if (!recipients.length) return NextResponse.json({ error: "There are no active recipients for this announcement audience." }, { status: 400 });

  const now = new Date().toISOString();
  const audience = scope === "school" ? ["school_admin", "teacher", "parent", "student"] : scope === "roles" ? roles : ["class"];

  const { data: announcement, error } = await admin.from("announcements").insert({
    school_id: ctx.schoolId,
    created_by: ctx.user.id,
    title,
    body: message,
    audience,
    audience_scope: scope,
    audience_roles: roles,
    class_id: scope === "class" ? input.class_id : null,
    priority,
    status: "published",
    publish_at: now,
    published_at: now,
    expires_at: expiresAt?.toISOString() || null
  }).select("id").single();

  if (error || !announcement) return NextResponse.json({ error: error?.message || "Unable to publish announcement." }, { status: 400 });

  {
    const { error: notificationError } = await admin.from("announcement_notifications").insert(
      recipients.map((user_id: string) => ({ school_id: ctx.schoolId, announcement_id: announcement.id, user_id }))
    );
    if (notificationError) {
      await admin.from("announcements").delete().eq("id", announcement.id).eq("school_id", ctx.schoolId);
      return NextResponse.json({ error: notificationError.message }, { status: 400 });
    }
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "publish_announcement",
    entity_type: "announcement",
    entity_id: announcement.id,
    new_values: { title, audience_scope: scope, audience_roles: roles, class_id: scope === "class" ? input.class_id : null },
    metadata: { priority, recipients: recipients.length }
  });
  if (auditError) {
    await admin.from("announcements").delete().eq("id", announcement.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: auditError.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, recipients: recipients.length });
}
