import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const userId = String(body.user_id || "");
  const action = String(body.action || "");
  if (!userId) return NextResponse.json({ error: "User is required." }, { status: 400 });
  const admin = createAdminClient();

  const { data: targetRoles, error: rolesError } = await admin.from("user_school_roles")
    .select("role,school_id,is_active")
    .eq("user_id", userId);
  if (rolesError) return NextResponse.json({ error: "Unable to verify target user roles." }, { status: 500 });
  if (!targetRoles?.length) return NextResponse.json({ error: "No E-School role memberships were found for this user." }, { status: 404 });
  if (targetRoles.some((role) => role.role === "super_admin") && action !== "reset_password") {
    return NextResponse.json({ error: "Super Admin accounts cannot be disabled from this directory." }, { status: 400 });
  }

  const schoolId = targetRoles.find((role) => role.school_id)?.school_id || null;
  if (action === "disable" || action === "enable") {
    const enabled = action === "enable";
    const { data: profile, error: profileReadError } = await admin.from("profiles")
      .select("is_active,updated_at")
      .eq("id", userId)
      .maybeSingle();
    if (profileReadError) return NextResponse.json({ error: "Unable to load target user profile." }, { status: 500 });
    if (!profile) return NextResponse.json({ error: "Target user profile not found." }, { status: 404 });

    const { error: profileError } = await admin.from("profiles")
      .update({ is_active: enabled, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (profileError) return NextResponse.json({ error: "Unable to update user profile status." }, { status: 500 });

    const { error: roleUpdateError } = await admin.from("user_school_roles")
      .update({ is_active: enabled })
      .eq("user_id", userId);
    if (roleUpdateError) {
      const restore = await admin.from("profiles").update({ is_active: profile.is_active, updated_at: profile.updated_at }).eq("id", userId);
      return NextResponse.json({ error: restore.error ? "Role update failed and profile rollback requires reconciliation." : "Unable to update user roles; profile change was rolled back." }, { status: 500 });
    }

    const { error: auditError } = await admin.from("audit_logs").insert({
      user_id: ctx.user.id,
      school_id: schoolId,
      action: `platform_user_${action}`,
      entity_type: "platform_user",
      entity_id: userId,
      old_values: { profile_active: profile.is_active, roles: targetRoles.map((role) => ({ role: role.role, school_id: role.school_id, is_active: role.is_active })) },
      new_values: { profile_active: enabled, roles_active: enabled }
    });
    if (auditError) {
      const profileRestore = await admin.from("profiles").update({ is_active: profile.is_active }).eq("id", userId);
      let roleRestoreError: string | null = null;
      for (const role of targetRoles) {
        const restore = await admin.from("user_school_roles")
          .update({ is_active: role.is_active })
          .eq("user_id", userId)
          .eq("school_id", role.school_id)
          .eq("role", role.role);
        if (restore.error) { roleRestoreError = restore.error.message; break; }
      }
      return NextResponse.json({
        error: profileRestore.error || roleRestoreError
          ? "User status audit failed and automatic rollback was incomplete. Reconciliation is required."
          : "User status was restored because audit logging failed."
      }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "reset_password") {
    const password = String(body.password || "");
    if (password.length < 12 || password.length > 256) {
      return NextResponse.json({ error: "Temporary password must be between 12 and 256 characters." }, { status: 400 });
    }
    const { data: existingUser, error: userReadError } = await admin.auth.admin.getUserById(userId);
    if (userReadError || !existingUser.user) {
      return NextResponse.json({ error: "Unable to verify target Auth user." }, { status: 500 });
    }
    const { error: intentAuditError } = await admin.from("audit_logs").insert({
      user_id: ctx.user.id,
      school_id: schoolId,
      action: "platform_user_password_reset_requested",
      entity_type: "platform_user",
      entity_id: userId,
      new_values: { must_change_password: true },
      reason: "Super Admin initiated a password reset; Auth update outcome follows"
    });
    if (intentAuditError) {
      return NextResponse.json({ error: "Password reset was not attempted because its audit intent could not be recorded." }, { status: 500 });
    }

    const metadata = { ...(existingUser.user.user_metadata || {}), must_change_password: true };
    const { error: resetError } = await admin.auth.admin.updateUserById(userId, {
      password,
      user_metadata: metadata
    });
    if (resetError) {
      const failureAudit = await admin.from("audit_logs").insert({
        user_id: ctx.user.id,
        school_id: schoolId,
        action: "platform_user_password_reset_failed",
        entity_type: "platform_user",
        entity_id: userId,
        reason: "Auth rejected the password reset after the request was audited"
      });
      return NextResponse.json({
        error: failureAudit.error
          ? "Password reset failed and the failure audit could not be recorded. Reconciliation is required."
          : "Unable to reset user password."
      }, { status: failureAudit.error ? 500 : 400 });
    }

    const { error: completionAuditError } = await admin.from("audit_logs").insert({
      user_id: ctx.user.id,
      school_id: schoolId,
      action: "platform_user_password_reset_completed",
      entity_type: "platform_user",
      entity_id: userId,
      reason: "Super Admin reset user password and required password change"
    });
    if (completionAuditError) {
      return NextResponse.json({ error: "Password reset completed, but the completion audit event failed. The prior request event is preserved for reconciliation." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
