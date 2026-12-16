import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveAnnouncementRecipients } from "@/lib/announcementRecipients";

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "teacher" || !ctx.schoolId) return NextResponse.json({ error: "Teacher access required." }, { status: 403 });

  const body = await request.json();
  const title = String(body.title || "").trim();
  const message = String(body.message || "").trim();
  if (!title || !message || !body.class_id) return NextResponse.json({ error: "Class, title and message are required." }, { status: 400 });

  const admin = createAdminClient();
  const { data: teacher } = await admin.from("teachers").select("id").eq("school_id", ctx.schoolId).eq("profile_id", ctx.user.id).maybeSingle();
  if (!teacher) return NextResponse.json({ error: "Teacher profile not found." }, { status: 404 });

  const { data: assignment } = await admin.from("teacher_assignments")
    .select("id").eq("school_id", ctx.schoolId).eq("teacher_id", teacher.id)
    .eq("class_id", body.class_id).eq("status", "active").limit(1).maybeSingle();
  if (!assignment) return NextResponse.json({ error: "You can only announce to an assigned class." }, { status: 403 });

  const { data: announcement, error } = await admin.from("announcements").insert({
    school_id: ctx.schoolId,
    created_by: ctx.user.id,
    title,
    body: message,
    audience_scope: "class",
    audience_roles: ["student", "parent"],
    class_id: body.class_id,
    priority: ["normal", "important", "urgent"].includes(body.priority) ? body.priority : "normal",
    status: "published",
    publish_at: new Date().toISOString(),
    expires_at: body.expires_at || null,
  }).select("id").single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const recipients = await resolveAnnouncementRecipients(ctx.schoolId, "class", ["student", "parent"], body.class_id);
  if (recipients.length) {
    const { error: notificationError } = await admin.from("announcement_notifications").insert(
      recipients.map((user_id) => ({ school_id: ctx.schoolId!, announcement_id: announcement.id, user_id }))
    );
    if (notificationError) return NextResponse.json({ error: notificationError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, recipients: recipients.length });
}
