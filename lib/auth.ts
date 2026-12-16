import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AppRole =
  | "super_admin"
  | "school_admin"
  | "teacher"
  | "parent"
  | "student";

const rolePriority: Record<AppRole, number> = {
  super_admin: 0,
  school_admin: 1,
  teacher: 2,
  parent: 3,
  student: 4
};

export async function requireUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  return { supabase, user };
}

type AuthUser = Awaited<ReturnType<typeof requireUser>>["user"];
type PrimaryRoleContext =
  | { user: AuthUser; role: "super_admin"; schoolId: null; schoolName: undefined }
  | { user: AuthUser; role: Exclude<AppRole, "super_admin">; schoolId: string; schoolName: string | undefined }
  | { user: AuthUser; role: undefined; schoolId: undefined; schoolName: undefined };

export const getPrimaryRole = cache(async function getPrimaryRole(): Promise<PrimaryRoleContext> {
  const { supabase, user } = await requireUser();

  if (user.user_metadata?.must_change_password === true) {
    redirect("/change-password");
  }

  // Keep this lookup independent of the schools relationship. A global
  // super-admin legitimately has school_id = null and must still resolve.
  const { data: roles, error } = await supabase
    .from("user_school_roles")
    .select("role, school_id, created_at")
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (error) {
    console.error("E-School role lookup failed:", {
      code: error.code,
      message: error.message
    });
    throw new Error("Unable to resolve account permissions.");
  }

  const validRoles = (roles ?? []).filter(
    (item): item is typeof item & { role: AppRole } =>
      Object.prototype.hasOwnProperty.call(rolePriority, item.role)
  );

  // A global Super Admin is not attached to a school. Resolve this role
  // explicitly before applying school-scoped role selection.
  const superAdmin = validRoles.find(
    (item) => item.role === "super_admin" && item.school_id === null
  );
  if (superAdmin) {
    return {
      user,
      role: "super_admin" as const,
      schoolId: null,
      schoolName: undefined
    };
  }

  const schoolRoles = validRoles.filter(
    (item): item is typeof item & { role: Exclude<AppRole, "super_admin">; school_id: string } =>
      item.role !== "super_admin" && typeof item.school_id === "string"
  );

  if (schoolRoles.length === 0) {
    return {
      user,
      role: undefined,
      schoolId: undefined,
      schoolName: undefined
    };
  }

  const schoolIds = new Set(
    schoolRoles.map((item) => item.school_id)
  );

  if (schoolIds.size > 1) {
    throw new Error(
      "This account has active access to multiple schools. A school-selection workflow is required before access can continue."
    );
  }

  const ordered = [...schoolRoles].sort((a, b) => {
    const priority = rolePriority[a.role] - rolePriority[b.role];
    return priority || String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
  });
  const primary = ordered[0];
  const schoolId: string = primary.school_id;

  let schoolName: string | undefined;
  if (schoolId) {
    const { data: school, error: schoolError } = await supabase
      .from("schools")
      .select("name")
      .eq("id", schoolId)
      .maybeSingle();

    if (schoolError) {
      console.error("E-School school lookup failed:", {
        code: schoolError.code,
        message: schoolError.message
      });
      throw new Error("Unable to load the assigned school.");
    }
    schoolName = school?.name;
  }

  return {
    user,
    role: primary.role,
    schoolId,
    schoolName
  };
});

export function roleHome(role?: AppRole) {
  switch (role) {
    case "super_admin": return "/super-admin";
    case "school_admin": return "/school-admin";
    case "teacher": return "/teacher";
    case "parent": return "/parent";
    case "student": return "/student";
    default: return "/no-role";
  }
}
