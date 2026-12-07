import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export async function resolveAnnouncementRecipients(
  schoolId: string,
  scope: string,
  roles: string[],
  classId?: string | null
): Promise<string[]> {
  const admin = createAdminClient();
  const users = new Set<string>();

  if (scope === "school" || scope === "roles") {
    let query = admin
      .from("user_school_roles")
      .select("user_id,role")
      .eq("school_id", schoolId)
      .eq("is_active", true);

    if (scope === "roles" && roles.length) query = query.in("role", roles);
    const { data, error } = await query;
    if (error) throw new Error("Unable to resolve school announcement recipients.");
    (data || []).forEach((row: any) => users.add(row.user_id));
  }

  if (scope === "class" && classId) {
    const includeRole = (role: string) => roles.length === 0 || roles.includes(role);

    const { data: enrollments, error: enrollmentError } = await admin
      .from("student_enrollments")
      .select("student_id")
      .eq("school_id", schoolId)
      .eq("class_id", classId)
      .eq("enrollment_status", "active");
    if (enrollmentError) throw new Error("Unable to resolve enrolled students for this announcement.");

    const studentIds = (enrollments || []).map((row: any) => row.student_id);
    if (studentIds.length && (includeRole("student") || includeRole("parent"))) {
      const { data: students, error: studentError } = includeRole("student")
        ? await admin
        .from("students")
        .select("id,profile_id")
        .eq("school_id", schoolId)
        .in("id", studentIds)
        : { data: [], error: null };
      if (studentError) throw new Error("Unable to resolve student announcement recipients.");
      (students || []).forEach((row: any) => row.profile_id && users.add(row.profile_id));

      const { data: links, error: linksError } = includeRole("parent")
        ? await admin
        .from("student_guardians")
        .select("guardian_id")
        .eq("school_id", schoolId)
        .in("student_id", studentIds)
        : { data: [], error: null };
      if (linksError) throw new Error("Unable to resolve parent announcement recipients.");

      const guardianIds = [...new Set((links || []).map((row: any) => row.guardian_id))];
      if (guardianIds.length) {
        const { data: guardians, error: guardianError } = await admin
          .from("guardians")
          .select("profile_id")
          .eq("school_id", schoolId)
          .in("id", guardianIds);
        if (guardianError) throw new Error("Unable to resolve linked parent accounts.");
        (guardians || []).forEach((row: any) => row.profile_id && users.add(row.profile_id));
      }
    }

    const { data: assignments, error: assignmentError } = includeRole("teacher")
      ? await admin
      .from("teacher_assignments")
      .select("teacher_id")
      .eq("school_id", schoolId)
      .eq("class_id", classId)
      .eq("status", "active")
      : { data: [], error: null };
    if (assignmentError) throw new Error("Unable to resolve assigned teachers for this announcement.");

    const teacherIds = [...new Set((assignments || []).map((row: any) => row.teacher_id))];
    if (teacherIds.length) {
      const { data: teachers, error: teacherError } = await admin
        .from("teachers")
        .select("profile_id")
        .eq("school_id", schoolId)
        .in("id", teacherIds);
      if (teacherError) throw new Error("Unable to resolve teacher announcement recipients.");
      (teachers || []).forEach((row: any) => row.profile_id && users.add(row.profile_id));
    }

    const { data: admins, error: adminError } = includeRole("school_admin")
      ? await admin
      .from("user_school_roles")
      .select("user_id")
      .eq("school_id", schoolId)
      .eq("role", "school_admin")
      .eq("is_active", true)
      : { data: [], error: null };
    if (adminError) throw new Error("Unable to resolve school administrator announcement recipients.");
    (admins || []).forEach((row: any) => users.add(row.user_id));
  }

  return [...users];
}
