import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

async function requireSuperAdmin() {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "super_admin") return null;
  return ctx;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ schoolId: string; userId: string }> }) {
  const ctx = await requireSuperAdmin();
  if (!ctx) return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const { schoolId, userId } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });

  const admin = createAdminClient();
  const { data: assignment, error: assignmentError } = await admin.from("user_school_roles")
    .select("user_id,is_active")
    .eq("school_id", schoolId)
    .eq("user_id", userId)
    .eq("role", "school_admin")
    .maybeSingle();
  if (assignmentError) return NextResponse.json({ error: "Unable to verify school administrator assignment." }, { status: 500 });
  if (!assignment) return NextResponse.json({ error: "School administrator assignment not found." }, { status: 404 });

  const firstName = body.first_name === undefined ? undefined : String(body.first_name).trim();
  const lastName = body.last_name === undefined ? undefined : String(body.last_name).trim();
  const email = body.email === undefined ? undefined : String(body.email).trim().toLowerCase();
  const password = body.temporary_password === undefined ? undefined : String(body.temporary_password);
  if (firstName !== undefined && (!firstName || firstName.length > 100)) return NextResponse.json({ error: "Enter a valid first name." }, { status: 400 });
  if (lastName !== undefined && (!lastName || lastName.length > 100)) return NextResponse.json({ error: "Enter a valid last name." }, { status: 400 });
  if (email !== undefined && (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (password !== undefined && (password.length < 12 || password.length > 256)) return NextResponse.json({ error: "Temporary password must be between 12 and 256 characters." }, { status: 400 });
  if (body.is_active !== undefined && typeof body.is_active !== "boolean") return NextResponse.json({ error: "is_active must be boolean." }, { status: 400 });

  const { data: existingUser, error: userReadError } = await admin.auth.admin.getUserById(userId);
  if (userReadError || !existingUser.user) return NextResponse.json({ error: "Unable to verify Auth user." }, { status: 500 });
  const currentMeta = existingUser.user.user_metadata || {};
  const authUpdates: Record<string, unknown> = {};
  if (email !== undefined) authUpdates.email = email;
  if (firstName !== undefined || lastName !== undefined || password !== undefined) {
    authUpdates.user_metadata = {
      ...currentMeta,
      ...(firstName !== undefined ? { first_name: firstName } : {}),
      ...(lastName !== undefined ? { last_name: lastName } : {}),
      ...(password !== undefined ? { must_change_password: true } : {})
    };
  }
  if (password !== undefined) authUpdates.password = password;

  let roleChanged = false;
  if (typeof body.is_active === "boolean" && body.is_active !== assignment.is_active) {
    const { data: changed, error } = await admin.from("user_school_roles").update({ is_active: body.is_active })
      .eq("school_id", schoolId).eq("user_id", userId).eq("role", "school_admin").eq("is_active", assignment.is_active)
      .select("user_id").maybeSingle();
    if (error) return NextResponse.json({ error: "Unable to update school administrator access." }, { status: 500 });
    if (!changed) return NextResponse.json({ error: "Administrator access changed concurrently. Refresh and retry." }, { status: 409 });
    roleChanged = true;
  }

  if (Object.keys(authUpdates).length) {
    const { error: userError } = await admin.auth.admin.updateUserById(userId, authUpdates);
    if (userError) {
      if (roleChanged) {
        const restore = await admin.from("user_school_roles").update({ is_active: assignment.is_active })
          .eq("school_id", schoolId).eq("user_id", userId).eq("role", "school_admin");
        if (restore.error) return NextResponse.json({ error: "Auth update failed and administrator access rollback requires reconciliation." }, { status: 500 });
      }
      return NextResponse.json({ error: "Unable to update school administrator account." }, { status: 400 });
    }
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: ctx.user.id,
    action: "school_admin_account_updated",
    entity_type: "school_admin",
    entity_id: userId,
    old_values: { is_active: assignment.is_active, email: existingUser.user.email },
    new_values: {
      is_active: typeof body.is_active === "boolean" ? body.is_active : assignment.is_active,
      email: email ?? existingUser.user.email,
      first_name: firstName,
      last_name: lastName,
      password_reset: password !== undefined
    }
  });
  if (auditError) {
    if (roleChanged) {
      const restore = await admin.from("user_school_roles").update({ is_active: assignment.is_active })
        .eq("school_id", schoolId).eq("user_id", userId).eq("role", "school_admin");
      if (restore.error) return NextResponse.json({ error: "Administrator audit failed and role rollback requires reconciliation." }, { status: 500 });
    }
    return NextResponse.json({ error: "Administrator account was updated, but audit logging failed. Reconciliation is required." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ schoolId: string; userId: string }> }) {
  const ctx = await requireSuperAdmin();
  if (!ctx) return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
  const { schoolId, userId } = await params;
  const admin = createAdminClient();

  const { data: assignment, error: readError } = await admin.from("user_school_roles")
    .select("user_id,is_active")
    .eq("school_id", schoolId)
    .eq("user_id", userId)
    .eq("role", "school_admin")
    .maybeSingle();
  if (readError) return NextResponse.json({ error: "Unable to load school administrator assignment." }, { status: 500 });
  if (!assignment) return NextResponse.json({ error: "School administrator assignment not found." }, { status: 404 });

  // Deactivate rather than hard-delete the membership so historical school access
  // and audit references remain traceable. The Auth identity is retained.
  const { data: changed, error: updateError } = await admin.from("user_school_roles")
    .update({ is_active: false })
    .eq("school_id", schoolId)
    .eq("user_id", userId)
    .eq("role", "school_admin")
    .eq("is_active", assignment.is_active)
    .select("user_id")
    .maybeSingle();
  if (updateError) return NextResponse.json({ error: "Unable to deactivate school administrator assignment." }, { status: 500 });
  if (!changed) return NextResponse.json({ error: "Administrator assignment changed concurrently. Refresh and retry." }, { status: 409 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: ctx.user.id,
    action: "school_admin_assignment_deactivated",
    entity_type: "school_admin",
    entity_id: userId,
    old_values: { is_active: assignment.is_active },
    new_values: { is_active: false }
  });
  if (auditError) {
    const restore = await admin.from("user_school_roles").update({ is_active: assignment.is_active })
      .eq("school_id", schoolId).eq("user_id", userId).eq("role", "school_admin");
    return NextResponse.json({ error: restore.error ? "Administrator audit failed and restoration requires reconciliation." : "Administrator assignment was restored because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
