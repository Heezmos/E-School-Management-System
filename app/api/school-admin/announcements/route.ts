import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveAnnouncementRecipients } from "@/lib/announcementRecipients";

const ALLOWED_AUDIENCE_ROLES = new Set(["teacher", "student", "parent", "school_admin"]);

export async function POST(req: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || !body.title || !body.message) {
    return NextResponse.json({ error: "Title and message are required." }, { status: 400 });
  }

  const scope = String(body.audience_scope || "school");
  const roles: string[] = Array.isArray(body.audience_roles)
    ? [...new Set((body.audience_roles as unknown[])
        .filter((role): role is string => typeof role === "string")
        .map((role) => role.trim())
        .filter(Boolean))]
    : [];
  const title = String(body.title).trim();
  const message = String(body.message).trim();
  const classId = String(body.class_id || "") || null;
  const expiresAt = String(body.expires_at || "").trim() || null;

  if (!["school", "roles", "class"].includes(scope)) {
    return NextResponse.json({ error: "Invalid audience." }, { status: 400 });
  }
  if (!title || !message || title.length > 180 || message.length > 10000) {
    return NextResponse.json({ error: "Enter a valid title and message within the allowed length." }, { status: 400 });
  }
  if (scope === "roles" && (!roles.length || roles.some((role) => !ALLOWED_AUDIENCE_ROLES.has(role)))) {
    return NextResponse.json({ error: "Select one or more valid school roles." }, { status: 400 });
  }
  if (scope === "class" && !classId) {
    return NextResponse.json({ error: "Select a class." }, { status: 400 });
  }
  if (expiresAt) {
    const expiry = new Date(expiresAt);
    if (Number.isNaN(expiry.getTime()) || expiry <= new Date()) {
      return NextResponse.json({ error: "The expiry date must be a valid future date." }, { status: 400 });
    }
  }

  const admin = createAdminClient();
  if (classId) {
    const { data: klass, error: classError } = await admin
      .from("classes")
      .select("id,status")
      .eq("id", classId)
      .eq("school_id", ctx.schoolId)
      .maybeSingle();
    if (classError) return NextResponse.json({ error: "Unable to verify selected class." }, { status: 500 });
    if (!klass || klass.status !== "active") {
      return NextResponse.json({ error: "The selected class is unavailable in this school." }, { status: 400 });
    }
  }

  const { data: announcement, error: announcementError } = await admin
    .from("announcements")
    .insert({
      school_id: ctx.schoolId,
      created_by: ctx.user.id,
      title,
      message,
      audience_scope: scope,
      audience_roles: roles,
      class_id: scope === "class" ? classId : null,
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
    recipients = await resolveAnnouncementRecipients(ctx.schoolId, scope, roles, classId);
  } catch (error) {
    const rollback = await admin.from("announcements").delete().eq("id", announcement.id).eq("school_id", ctx.schoolId);
    if (rollback.error) {
      console.error("Announcement rollback failed after recipient lookup error", {
        announcementId: announcement.id,
        lookupError: error instanceof Error ? error.message : "Unknown lookup error",
        rollbackError: rollback.error.message
      });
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
    action: "school_admin_publish_announcement",
    entity_type: "announcement",
    entity_id: announcement.id,
    new_values: { audience_scope: scope, audience_roles: roles, class_id: classId, recipients: recipients.length }
  });

  if (auditError) {
    if (recipients.length) {
      const { error: notificationCleanupError } = await admin
        .from("announcement_notifications")
        .delete()
        .eq("announcement_id", announcement.id);
      if (notificationCleanupError) {
        console.error("Announcement notification rollback failed after audit error", {
          announcementId: announcement.id,
          auditError: auditError.message,
          cleanupError: notificationCleanupError.message
        });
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
