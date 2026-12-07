import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveAnnouncementRecipients } from "@/lib/announcementRecipients";

export async function POST(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "teacher" || !ctx.schoolId) {
    return NextResponse.json({ error: "Teacher access required." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || !body.title || !body.message || !body.class_id) {
    return NextResponse.json({ error: "Class, title and message are required." }, { status: 400 });
  }

  const title = String(body.title).trim();
  const message = String(body.message).trim();
  const classId = String(body.class_id);
  const expiresAt = String(body.expires_at || "").trim() || null;
  if (!title || !message || title.length > 180 || message.length > 10000) {
    return NextResponse.json({ error: "Enter a valid title and message within the allowed length." }, { status: 400 });
  }
  if (expiresAt) {
    const expiry = new Date(expiresAt);
    if (Number.isNaN(expiry.getTime()) || expiry <= new Date()) {
      return NextResponse.json({ error: "The expiry date must be a valid future date." }, { status: 400 });
    }
  }

  const admin = createAdminClient();
  const { data: teacher, error: teacherError } = await admin
    .from("teachers")
    .select("id")
    .eq("school_id", ctx.schoolId)
    .eq("profile_id", ctx.user.id)
    .eq("status", "active")
    .maybeSingle();

  if (teacherError) return NextResponse.json({ error: "Unable to verify teacher profile." }, { status: 500 });
  if (!teacher) return NextResponse.json({ error: "Active teacher profile not found." }, { status: 404 });

  const { data: assignment, error: assignmentError } = await admin
    .from("teacher_assignments")
    .select("id")
    .eq("school_id", ctx.schoolId)
    .eq("teacher_id", teacher.id)
    .eq("class_id", classId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  if (assignmentError) return NextResponse.json({ error: "Unable to verify class assignment." }, { status: 500 });
  if (!assignment) return NextResponse.json({ error: "You can only announce to an assigned class." }, { status: 403 });

  const { data: announcement, error: announcementError } = await admin
    .from("announcements")
    .insert({
      school_id: ctx.schoolId,
      created_by: ctx.user.id,
      title,
      message,
      audience_scope: "class",
      audience_roles: ["student", "parent"],
      class_id: classId,
      priority: ["normal", "important", "urgent"].includes(body.priority) ? body.priority : "normal",
      status: "published",
      publish_at: new Date().toISOString(),
      expires_at: expiresAt
    })
    .select("id")
    .single();

  if (announcementError || !announcement) {
    return NextResponse.json({ error: announcementError?.message || "Unable to publish announcement." }, { status: 400 });
  }

  let recipients: string[];
  try {
    recipients = await resolveAnnouncementRecipients(ctx.schoolId, "class", ["student", "parent"], classId);
  } catch {
    const rollback = await admin.from("announcements").delete().eq("id", announcement.id).eq("school_id", ctx.schoolId);
    if (rollback.error) {
      console.error("Teacher announcement rollback failed after recipient lookup error", { announcementId: announcement.id, rollbackError: rollback.error.message });
      return NextResponse.json({ error: "Announcement recipient lookup failed and requires platform reconciliation." }, { status: 500 });
    }
    return NextResponse.json({ error: "Unable to resolve the announcement audience." }, { status: 500 });
  }
  if (recipients.length) {
    const { error: notificationError } = await admin
      .from("announcement_notifications")
      .insert(recipients.map((userId) => ({ announcement_id: announcement.id, user_id: userId })));

    if (notificationError) {
      const rollback = await admin.from("announcements").delete().eq("id", announcement.id).eq("school_id", ctx.schoolId);
      if (rollback.error) {
        console.error("Announcement rollback failed after notification error", {
          announcementId: announcement.id,
          notificationError: notificationError.message,
          rollbackError: rollback.error.message
        });
        return NextResponse.json({ error: "Announcement publishing failed and requires platform reconciliation." }, { status: 500 });
      }
      return NextResponse.json({ error: "Unable to create announcement notifications." }, { status: 400 });
    }
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "teacher_publish_class_announcement",
    entity_type: "announcement",
    entity_id: announcement.id,
    new_values: { class_id: classId, audience_roles: ["student", "parent"], recipients: recipients.length }
  });

  if (auditError) {
    if (recipients.length) {
      const { error: notificationCleanupError } = await admin.from("announcement_notifications").delete().eq("announcement_id", announcement.id);
      if (notificationCleanupError) {
        console.error("Teacher announcement notification rollback failed after audit error", { announcementId: announcement.id, auditError: auditError.message, cleanupError: notificationCleanupError.message });
        return NextResponse.json({ error: "Announcement audit failed and requires platform reconciliation." }, { status: 500 });
      }
    }
    const rollback = await admin.from("announcements").delete().eq("id", announcement.id).eq("school_id", ctx.schoolId);
    if (rollback.error) {
      console.error("Announcement rollback failed after audit error", {
        announcementId: announcement.id,
        auditError: auditError.message,
        rollbackError: rollback.error.message
      });
      return NextResponse.json({ error: "Announcement audit failed and requires platform reconciliation." }, { status: 500 });
    }
    return NextResponse.json({ error: "Unable to record the announcement audit event." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, recipients: recipients.length });
}
