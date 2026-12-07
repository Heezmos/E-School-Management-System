import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const SCHOOL_ADMIN_ASSIGNABLE = new Set(["teacher", "parent", "student"]);
const SUPER_ADMIN_ASSIGNABLE = new Set(["school_admin", "teacher", "parent", "student"]);

type ActiveRole = {
  role: string;
  school_id: string | null;
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: callerRoles, error: roleLookupError } = await supabase
    .from("user_school_roles")
    .select("role, school_id")
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (roleLookupError) {
    return NextResponse.json({ error: "Unable to verify administrator permissions." }, { status: 500 });
  }

  const activeRoles = (callerRoles || []) as ActiveRole[];
  const isSuperAdmin = activeRoles.some((membership) => membership.role === "super_admin");
  const schoolAdminMemberships = activeRoles.filter((membership) => membership.role === "school_admin");

  if (!isSuperAdmin && schoolAdminMemberships.length === 0) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  }

  // School administrators must never inherit an arbitrary school from limit(1).
  // Until the product has a school switcher, ambiguous multi-school access is denied.
  const schoolAdminSchoolIds = [...new Set(schoolAdminMemberships.map((membership) => membership.school_id).filter((id): id is string => Boolean(id)))];
  if (!isSuperAdmin && schoolAdminSchoolIds.length !== 1) {
    return NextResponse.json({ error: "Your account has ambiguous school access. Contact platform support." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const email = String(body.email || "").trim().toLowerCase();
  const firstName = String(body.first_name || "").trim();
  const lastName = String(body.last_name || "").trim();
  const role = String(body.role || "");
  const temporaryPassword = String(body.password || "");
  const requestedSchoolId = String(body.school_id || "").trim();
  const schoolId = isSuperAdmin ? requestedSchoolId : schoolAdminSchoolIds[0];

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !schoolId || !firstName || !lastName) {
    return NextResponse.json({ error: "Name, valid email and school are required." }, { status: 400 });
  }
  if (temporaryPassword.length < 12 || temporaryPassword.length > 256) {
    return NextResponse.json({ error: "Temporary password must be between 12 and 256 characters." }, { status: 400 });
  }

  const allowed = isSuperAdmin ? SUPER_ADMIN_ASSIGNABLE.has(role) : SCHOOL_ADMIN_ASSIGNABLE.has(role);
  if (!allowed) {
    return NextResponse.json({ error: "You cannot assign that role." }, { status: 403 });
  }

  if (role === "teacher" && !String(body.teacher_number || "").trim()) {
    return NextResponse.json({ error: "Teacher number is required." }, { status: 400 });
  }
  if (role === "student" && !String(body.student_number || "").trim()) {
    return NextResponse.json({ error: "Student number is required." }, { status: 400 });
  }

  const admin = createAdminClient();

  // Validate the target school using privileged access only after verifying
  // the caller's trusted role. Never trust a school_id supplied by the browser.
  const { data: targetSchool, error: schoolError } = await admin
    .from("schools")
    .select("id, status")
    .eq("id", schoolId)
    .maybeSingle();

  if (schoolError) {
    return NextResponse.json({ error: "Unable to verify the selected school." }, { status: 500 });
  }
  if (!targetSchool || targetSchool.status !== "active") {
    return NextResponse.json({ error: "The selected school is unavailable." }, { status: 400 });
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: {
      first_name: firstName,
      last_name: lastName,
      must_change_password: true
    }
  });

  if (createError || !created.user) {
    return NextResponse.json({ error: createError?.message || "Unable to create user." }, { status: 400 });
  }

  const uid = created.user.id;

  // Supabase Auth creation and Postgres writes are not one transaction. Check
  // every write and compensate on failure rather than returning partial success.
  try {
    const { error: profileError } = await admin.from("profiles").upsert({
      id: uid,
      first_name: firstName,
      last_name: lastName,
      email,
      phone: String(body.phone || "").trim() || null,
      is_active: true
    });
    if (profileError) throw profileError;

    const { error: roleError } = await admin.from("user_school_roles").insert({
      user_id: uid,
      school_id: schoolId,
      role,
      is_active: true
    });
    if (roleError) throw roleError;

    if (role === "teacher") {
      const { error } = await admin.from("teachers").insert({
        school_id: schoolId,
        profile_id: uid,
        teacher_number: String(body.teacher_number).trim(),
        status: "active",
        employment_status: "active",
        hire_date: String(body.hire_date || "").trim() || null,
        specialization: String(body.specialization || "").trim() || null
      });
      if (error) throw error;
    }

    if (role === "parent") {
      const { error } = await admin.from("guardians").insert({
        school_id: schoolId,
        profile_id: uid,
        occupation: String(body.occupation || "").trim() || null,
        address: String(body.address || "").trim() || null
      });
      if (error) throw error;
    }

    if (role === "student") {
      const { error } = await admin.from("students").insert({
        school_id: schoolId,
        profile_id: uid,
        student_number: String(body.student_number).trim(),
        admission_number: String(body.admission_number || "").trim() || null,
        first_name: firstName,
        middle_name: String(body.middle_name || "").trim() || null,
        last_name: lastName,
        date_of_birth: String(body.date_of_birth || "").trim() || null,
        gender: String(body.gender || "").trim() || null,
        admission_date: String(body.admission_date || "").trim() || null,
        status: "active"
      });
      if (error) throw error;
    }

    const { error: auditError } = await admin.from("audit_logs").insert({
      school_id: schoolId,
      user_id: user.id,
      action: "create",
      entity_type: "platform_user",
      entity_id: uid,
      new_values: { email, role, first_name: firstName, last_name: lastName }
    });
    if (auditError) throw auditError;

    return NextResponse.json({
      ok: true,
      user_id: uid,
      role,
      school_id: schoolId,
      password_change_required: true
    });
  } catch (error) {
    // Remove any dependent records created before the failure. Check every
    // compensation step; never delete the Auth identity while dependent rows
    // remain in an unknown state.
    const cleanupSteps = [
      () => admin.from("students").delete().eq("profile_id", uid),
      () => admin.from("teachers").delete().eq("profile_id", uid),
      () => admin.from("guardians").delete().eq("profile_id", uid),
      () => admin.from("user_school_roles").delete().eq("user_id", uid),
      () => admin.from("profiles").delete().eq("id", uid)
    ];

    let cleanupError: string | null = null;
    for (const cleanupStep of cleanupSteps) {
      const result = await cleanupStep();
      if (result.error) {
        cleanupError = result.error.message;
        break;
      }
    }

    if (!cleanupError) {
      const authCleanup = await admin.auth.admin.deleteUser(uid);
      if (authCleanup.error) cleanupError = authCleanup.error.message;
    }

    if (cleanupError) {
      console.error("E-School onboarding compensation failed", {
        userId: uid,
        cause: error instanceof Error ? error.message : "Unknown database error",
        cleanupError
      });
      return NextResponse.json({
        error: "User onboarding failed and automatic cleanup was incomplete. Platform support must reconcile this account.",
        user_id: uid
      }, { status: 500 });
    }

    return NextResponse.json({
      error: error instanceof Error ? error.message : "Unable to complete user onboarding."
    }, { status: 400 });
  }
}
