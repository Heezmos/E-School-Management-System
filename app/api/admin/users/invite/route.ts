import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const SCHOOL_ADMIN_ASSIGNABLE = new Set(["teacher", "parent", "student"]);
const SUPER_ADMIN_ASSIGNABLE = new Set(["school_admin", "teacher", "parent", "student"]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: callerRoles, error: callerRoleError } = await supabase
    .from("user_school_roles").select("role, school_id")
    .eq("user_id", user.id).eq("is_active", true);
  if (callerRoleError) return NextResponse.json({ error: "Unable to verify administrator permissions." }, { status: 500 });

  const isSuperAdmin = (callerRoles ?? []).some((item) => item.role === "super_admin" && item.school_id === null);
  const schoolAdminRole = (callerRoles ?? []).find((item) => item.role === "school_admin" && item.school_id);
  if (!isSuperAdmin && !schoolAdminRole) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }

  const email = String(body.email || "").trim().toLowerCase();
  const firstName = String(body.first_name || "").trim();
  const lastName = String(body.last_name || "").trim();
  const role = String(body.role || "");
  const temporaryPassword = String(body.password || "");
  const schoolId = isSuperAdmin ? String(body.school_id || "").trim() : String(schoolAdminRole?.school_id || "");

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !schoolId || !firstName || !lastName) {
    return NextResponse.json({ error: "First name, last name, valid email and school are required." }, { status: 400 });
  }
  if (temporaryPassword.length < 8) return NextResponse.json({ error: "Temporary password must be at least 8 characters." }, { status: 400 });
  const allowed = isSuperAdmin ? SUPER_ADMIN_ASSIGNABLE.has(role) : SCHOOL_ADMIN_ASSIGNABLE.has(role);
  if (!allowed) return NextResponse.json({ error: "You cannot assign that role." }, { status: 403 });

  const teacherNumber = String(body.teacher_number || "").trim();
  const studentNumber = String(body.student_number || "").trim();
  const admissionDate = String(body.admission_date || "").trim();
  const admissionNumber = String(body.admission_number || "").trim();
  if (role === "teacher" && !teacherNumber) return NextResponse.json({ error: "Teacher number is required." }, { status: 400 });
  if (role === "student" && (!studentNumber || !admissionDate || !admissionNumber)) {
    return NextResponse.json({ error: "Student number, admission number and admission date are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: school, error: schoolError } = await admin.from("schools").select("id,status").eq("id", schoolId).maybeSingle();
  if (schoolError) return NextResponse.json({ error: "Unable to verify the selected school." }, { status: 500 });
  if (!school) return NextResponse.json({ error: "The selected school does not exist." }, { status: 404 });
  if (!isSuperAdmin && school.status !== "active") return NextResponse.json({ error: "This school is not active and cannot onboard additional users." }, { status: 403 });
  if (!isSuperAdmin && schoolAdminRole?.school_id !== schoolId) return NextResponse.json({ error: "You cannot add users to another school." }, { status: 403 });

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email, password: temporaryPassword, email_confirm: true,
    user_metadata: { first_name: firstName, last_name: lastName },
    app_metadata: { must_change_password: true }
  });
  if (createError || !created.user) return NextResponse.json({ error: createError?.message || "Unable to create user." }, { status: 400 });

  const uid = created.user.id;
  try {
    const { error: profileError } = await admin.from("profiles").insert({
      id: uid, first_name: firstName, last_name: lastName, email,
      phone: String(body.phone || "").trim() || null, is_active: true
    });
    if (profileError) throw profileError;

    const { error: roleError } = await admin.from("user_school_roles").insert({
      user_id: uid, school_id: schoolId, role, is_active: true
    });
    if (roleError) throw roleError;

    if (role === "teacher") {
      const { error } = await admin.from("teachers").insert({
        school_id: schoolId, profile_id: uid, first_name: firstName, last_name: lastName,
        teacher_number: teacherNumber, employment_status: "active", status: "active",
        hire_date: typeof body.hire_date === "string" ? body.hire_date : null, specialization: String(body.specialization || "").trim() || null
      });
      if (error) throw error;
    }
    if (role === "parent") {
      const { error } = await admin.from("guardians").insert({
        school_id: schoolId, profile_id: uid, first_name: firstName, last_name: lastName,
        occupation: String(body.occupation || "").trim() || null, address: String(body.address || "").trim() || null
      });
      if (error) throw error;
    }
    if (role === "student") {
      const { error } = await admin.from("students").insert({
        school_id: schoolId, profile_id: uid, student_number: studentNumber,
        admission_number: admissionNumber, first_name: firstName,
        middle_name: String(body.middle_name || "").trim() || null, last_name: lastName,
        date_of_birth: typeof body.date_of_birth === "string" ? body.date_of_birth : null, gender: typeof body.gender === "string" ? body.gender : null,
        admission_date: admissionDate, status: "active"
      });
      if (error) throw error;
    }

    const { error: auditError } = await admin.from("audit_logs").insert({
      school_id: schoolId, actor_id: user.id, user_id: uid, action: "create",
      entity_type: "platform_user", entity_id: uid,
      metadata: { email, role, first_name: firstName, last_name: lastName },
      new_values: { email, role, first_name: firstName, last_name: lastName }
    });
    if (auditError) throw auditError;

    if (role === "school_admin" && school.status === "pending") {
      const { error: activateError } = await admin.from("schools").update({ status: "active" }).eq("id", schoolId);
      if (activateError) throw activateError;
    }

    return NextResponse.json({ ok: true, user_id: uid, role, school_id: schoolId, password_change_required: true });
  } catch (error: unknown) {
    // Compensate every possible profile-linked record before deleting the
    // Auth identity, so a failed onboarding attempt cannot leave orphan rows.
    await Promise.all([
      admin.from("teachers").delete().eq("profile_id", uid),
      admin.from("students").delete().eq("profile_id", uid),
      admin.from("guardians").delete().eq("profile_id", uid),
      admin.from("user_school_roles").delete().eq("user_id", uid).eq("school_id", schoolId),
      admin.from("profiles").delete().eq("id", uid)
    ]);
    await admin.auth.admin.deleteUser(uid);
    const message = error instanceof Error ? error.message : "Unable to complete user onboarding.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
