import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AppRole =
  | "super_admin"
  | "school_admin"
  | "teacher"
  | "parent"
  | "student";

type SchoolRole = Exclude<AppRole, "super_admin">;
type AuthUser = Awaited<ReturnType<typeof requireUser>>["user"];

export type PrimaryRoleContext =
  | { user: AuthUser; role: "super_admin"; schoolId: null; schoolName: string | undefined }
  | { user: AuthUser; role: SchoolRole; schoolId: string; schoolName: string | undefined }
  | { user: AuthUser; role: undefined; schoolId: undefined; schoolName: undefined };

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
  if (error) {
    console.error("E-School session verification failed.", {
      code: error.code, message: error.message, status: error.status
    });
  }
  if (!user) redirect("/login");
  return { supabase, user };
}

export async function getPrimaryRole(): Promise<PrimaryRoleContext> {
  const { supabase, user } = await requireUser();

  if (user.user_metadata?.must_change_password === true) {
    redirect("/change-password");
  }

  // Keep this lookup on the authenticated user's session. Avoid a privileged
  // service-key dependency and avoid an embedded schools join while resolving
  // the primary role; the role table's RLS policy scopes rows to this user.
  const { data: roles, error } = await supabase
    .from("user_school_roles")
    .select("role, school_id, created_at")
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (error) {
    console.error("E-School role lookup failed.", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
      status: error.status
    });
    throw new Error("Unable to resolve account permissions.");
  }

  if (!roles?.length) {
    return { user, role: undefined, schoolId: undefined, schoolName: undefined };
  }

  const valid = roles.filter((x: any) =>
    Object.prototype.hasOwnProperty.call(rolePriority, x.role)
  );
  if (!valid.length) {
    return { user, role: undefined, schoolId: undefined, schoolName: undefined };
  }

  const platformRole = valid.find((x: any) => x.role === "super_admin");
  if (platformRole) {
    return { user, role: "super_admin", schoolId: null, schoolName: undefined };
  }

  const schoolIds = new Set(valid.map((x: any) => x.school_id).filter(Boolean));
  if (schoolIds.size > 1) {
    throw new Error(
      "This account has active access to multiple schools. A school-selection workflow is required before access can continue."
    );
  }

  valid.sort((a: any, b: any) => {
    const priority = rolePriority[a.role as AppRole] - rolePriority[b.role as AppRole];
    return priority || String(a.created_at || "").localeCompare(String(b.created_at || ""));
  });

  const primary = valid[0];
  const schoolId = primary.school_id as string | null | undefined;
  if (!schoolId) {
    throw new Error(
      "This school account has no active school assignment. Contact the platform administrator."
    );
  }

  const { data: school, error: schoolError } = await supabase
    .from("schools")
    .select("name")
    .eq("id", schoolId)
    .maybeSingle();

  if (schoolError) {
    console.error("E-School school-name lookup failed.", {
      code: schoolError.code,
      message: schoolError.message,
      details: schoolError.details,
      hint: schoolError.hint,
      status: schoolError.status
    });
  }

  return {
    user,
    role: primary.role as SchoolRole,
    schoolId,
    schoolName: school?.name ?? undefined
  };
}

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
