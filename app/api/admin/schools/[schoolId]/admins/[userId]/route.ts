import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function requireSuperAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: roles, error } = await supabase.from("user_school_roles")
    .select("role,school_id").eq("user_id", user.id).eq("is_active", true);
  if (error) return { error: NextResponse.json({ error: "Unable to verify administrator permissions." }, { status: 500 }) };
  if (!(roles ?? []).some((role) => role.role === "super_admin" && role.school_id === null)) {
    return { error: NextResponse.json({ error: "Super Admin access required." }, { status: 403 }) };
  }
  return { user };
}

export async function PATCH(request: Request, { params }: { params: Promise<{ schoolId: string; userId: string }> }) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;
  const { schoolId, userId } = await params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const admin = createAdminClient();

  const { data: assignment, error: assignmentError } = await admin.from("user_school_roles")
    .select("user_id,is_active").eq("school_id", schoolId).eq("user_id", userId).eq("role", "school_admin").maybeSingle();
  if (assignmentError) return NextResponse.json({ error: "Unable to verify school administrator assignment." }, { status: 500 });
  if (!assignment) return NextResponse.json({ error: "School administrator assignment not found." }, { status: 404 });

  const firstName = body.first_name === undefined ? undefined : String(body.first_name).trim();
  const lastName = body.last_name === undefined ? undefined : String(body.last_name).trim();
  const email = body.email === undefined ? undefined : String(body.email).trim().toLowerCase();
  const password = body.temporary_password === undefined ? undefined : String(body.temporary_password);
  if (firstName !== undefined && !firstName) return NextResponse.json({ error: "First name cannot be empty." }, { status: 400 });
  if (lastName !== undefined && !lastName) return NextResponse.json({ error: "Last name cannot be empty." }, { status: 400 });
  if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (password !== undefined && password.length < 8) return NextResponse.json({ error: "Temporary password must be at least 8 characters." }, { status: 400 });
  if (body.is_active !== undefined && typeof body.is_active !== "boolean") return NextResponse.json({ error: "is_active must be true or false." }, { status: 400 });

  const { data: existingResult, error: getUserError } = await admin.auth.admin.getUserById(userId);
  if (getUserError || !existingResult.user) return NextResponse.json({ error: "Administrator Auth account could not be found." }, { status: 404 });
  const currentMeta = existingResult.user.user_metadata || {};
  const currentAppMeta = existingResult.user.app_metadata || {};
  const authUpdates: Record<string, unknown> = {};
  if (email !== undefined) authUpdates.email = email;
  if (firstName !== undefined || lastName !== undefined) {
    authUpdates.user_metadata = {
      ...currentMeta,
      ...(firstName !== undefined ? { first_name: firstName } : {}),
      ...(lastName !== undefined ? { last_name: lastName } : {})
    };
  }
  if (password !== undefined) {
    authUpdates.password = password;
    authUpdates.app_metadata = { ...currentAppMeta, must_change_password: true };
  }

  if (Object.keys(authUpdates).length) {
    const { error } = await admin.auth.admin.updateUserById(userId, authUpdates);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const profileUpdates: { first_name?: string; last_name?: string; email?: string } = {};
  if (firstName !== undefined) profileUpdates.first_name = firstName;
  if (lastName !== undefined) profileUpdates.last_name = lastName;
  if (email !== undefined) profileUpdates.email = email;
  if (Object.keys(profileUpdates).length) {
    const { error } = await admin.from("profiles").update(profileUpdates).eq("id", userId);
    if (error) return NextResponse.json({ error: "Auth account updated, but profile synchronization failed: " + error.message }, { status: 500 });
  }

  if (typeof body.is_active === "boolean") {
    const { error } = await admin.from("user_school_roles").update({ is_active: body.is_active })
      .eq("school_id", schoolId).eq("user_id", userId).eq("role", "school_admin");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: schoolId, actor_id: auth.user.id, user_id: userId,
    action: "update", entity_type: "school_admin", entity_id: userId,
    metadata: { changed_fields: [...Object.keys(profileUpdates), ...(password !== undefined ? ["password_reset"] : []), ...(body.is_active !== undefined ? ["is_active"] : [])] },
    new_values: { ...profileUpdates, ...(body.is_active !== undefined ? { is_active: body.is_active } : {}), ...(password !== undefined ? { password_reset: true } : {}) }
  });
  if (auditError) return NextResponse.json({ error: "Administrator was updated, but the audit event could not be saved: " + auditError.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ schoolId: string; userId: string }> }) {
  const auth = await requireSuperAdmin();
  if (auth.error) return auth.error;
  const { schoolId, userId } = await params;
  const admin = createAdminClient();

  const { data: assignment, error: assignmentError } = await admin.from("user_school_roles")
    .select("user_id").eq("school_id", schoolId).eq("user_id", userId).eq("role", "school_admin").maybeSingle();
  if (assignmentError) return NextResponse.json({ error: "Unable to verify school administrator assignment." }, { status: 500 });
  if (!assignment) return NextResponse.json({ error: "School administrator assignment not found." }, { status: 404 });

  const { error: removeError } = await admin.from("user_school_roles").delete()
    .eq("school_id", schoolId).eq("user_id", userId).eq("role", "school_admin");
  if (removeError) return NextResponse.json({ error: removeError.message }, { status: 400 });

  const { count, error: countError } = await admin.from("user_school_roles")
    .select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (countError) {
    await admin.from("user_school_roles").insert({ school_id: schoolId, user_id: userId, role: "school_admin", is_active: true });
    return NextResponse.json({ error: "Unable to verify remaining account access; removal was rolled back." }, { status: 500 });
  }

  if ((count ?? 0) === 0) {
    const { error: deleteUserError } = await admin.auth.admin.deleteUser(userId);
    if (deleteUserError) {
      await admin.from("user_school_roles").insert({ school_id: schoolId, user_id: userId, role: "school_admin", is_active: true });
      return NextResponse.json({ error: "Account removal failed; school administrator access was restored." }, { status: 500 });
    }
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: schoolId, actor_id: auth.user.id, user_id: userId,
    action: "delete", entity_type: "school_admin", entity_id: userId,
    metadata: { removed_from_school: schoolId, auth_account_deleted: (count ?? 0) === 0 },
    old_values: { role: "school_admin", school_id: schoolId }
  });
  if (auditError) return NextResponse.json({ error: "Removal completed, but the audit event could not be saved: " + auditError.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
