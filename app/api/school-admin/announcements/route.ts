import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveAnnouncementRecipients } from "@/lib/announcementRecipients";

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const body = await request.json();
  const scope = String(body.audience_scope || "school");
  const roles = Array.isArray(body.audience_roles) ? body.audience_roles : [];
  const title = String(body.title || "").trim();
  const message = String(body.message || "").trim();

  if (!title || !message) return NextResponse.json({ error: "Title and message are required." }, { status: 400 });
  if (!["school", "roles", "class"].includes(scope)) return NextResponse.json({ error: "Invalid audience." }, { status: 400 });
  if (scope === "class" && !body.class_id) return NextResponse.json({ error: "Select a class." }, { status: 400 });

  const admin = createAdminClient();
  const { data: announcement, error } = await admin
    .from("announcements")
    .insert({
      school_id: ctx.schoolId,
      created_by: ctx.user.id,
      title,
      body: message,
      audience_scope: scope,
      audience_roles: roles,
      class_id: scope === "class" ? body.class_id : null,
      priority: ["normal", "important", "urgent"].includes(body.priority) ? body.priority : "normal",
      status: "published",
      publish_at: new Date().toISOString(),
      expires_at: body.expires_at || null,
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const recipients = await resolveAnnouncementRecipients(ctx.schoolId, scope, roles, body.class_id || null);
  if (recipients.length) {
    const { error: notificationError } = await admin.from("announcement_notifications").insert(
      recipients.map((user_id) => ({ school_id: ctx.schoolId!, announcement_id: announcement.id, user_id }))
    );
    if (notificationError) return NextResponse.json({ error: notificationError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, recipients: recipients.length });
}
