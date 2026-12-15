import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type AppRole =
  | "super_admin"
  | "school_admin"
  | "teacher"
  | "parent"
  | "student";

type SchoolRole = Exclude<AppRole, "super_admin">;
type AuthUser = Awaited<ReturnType<typeof requireUser>>["user"];

export type PrimaryRoleContext =
  | {
      user: AuthUser;
      role: "super_admin";
      schoolId: null;
      schoolName: string | undefined;
    }
  | {
      user: AuthUser;
      role: SchoolRole;
      schoolId: string;
      schoolName: string | undefined;
    }
  | {
      user: AuthUser;
      role: undefined;
      schoolId: undefined;
      schoolName: undefined;
    };

const rolePriority: Record<AppRole, number> = {
  super_admin: 0,
  school_admin: 1,
  teacher: 2,
  parent: 3,
  student: 4
};

export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");
  return { supabase, user };
}

export async function getPrimaryRole(): Promise<PrimaryRoleContext> {
  const { user } = await requireUser();

  if (user.user_metadata?.must_change_password === true) {
    redirect("/change-password");
  }

  // Auth is verified with the user's cookie first. Read only that verified
  // user's memberships through the server-only client so role resolution
  // does not depend on PostgREST browser-role grants or RLS policy behavior.
  const admin = createAdminClient();
  const { data: roles, error } = await admin
    .from("user_school_roles")
    .select("role, school_id, created_at, schools(name)")
    .eq("user_id", user.id)
    .eq("is_active", true);

  if (error) {
    console.error("E-School privileged role lookup failed.", {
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
    return {
      user,
      role: "super_admin",
      schoolId: null,
      schoolName: (platformRole.schools?.name as string | null | undefined) ?? undefined
    };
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
  const schoolName = (primary.schools?.name as string | null | undefined) ?? undefined;

  const schoolId = primary.school_id as string | null | undefined;
  if (!schoolId) {
    throw new Error(
      "This school account has no active school assignment. Contact the platform administrator."
    );
  }

  return {
    user,
    role: primary.role as SchoolRole,
    schoolId,
    schoolName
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
