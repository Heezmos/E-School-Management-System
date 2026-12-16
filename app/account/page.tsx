import { redirect } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import AccountProfile from "@/components/AccountProfile";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const navs: Record<string, string[]> = {
  school_admin: ["Dashboard", "School Setup", "User Management", "Teachers", "Students", "Parents & Guardians", "Classes", "Subjects", "Assessments", "Attendance", "Results & Reports", "Analytics", "Announcements", "Help & Support", "Profile"],
  teacher: ["Dashboard", "My Classes", "Assessments", "Scores", "Attendance", "Student Feedback", "Analytics", "Announcements", "Profile"],
  student: ["Dashboard", "My Subjects", "Assessments", "Results", "Attendance", "Feedback", "Progress Analytics", "Report Cards", "Announcements", "Profile"],
  parent: ["Home", "My Children", "Progress Analytics", "Reports", "Attendance", "Feedback", "Notifications", "Announcements", "Profile"],
  super_admin: ["Dashboard", "Schools", "Applications", "Subscriptions", "Platform Users", "Analytics", "Support", "Audit Logs", "Settings", "Profile"]
};

export default async function AccountPage() {
  const ctx = await getPrimaryRole();
  if (!ctx.role) redirect("/no-role");

  const supabase = await createClient();
  const [{ data: profile }, { data: school }] = await Promise.all([
    supabase
      .from("profiles")
      .select("first_name,last_name,email,phone,avatar_url,is_active")
      .eq("id", ctx.user.id)
      .maybeSingle(),
    ctx.schoolId
      ? supabase
          .from("schools")
          .select("id,name,school_code,email,phone,address,city,country,status")
          .eq("id", ctx.schoolId)
          .maybeSingle()
      : Promise.resolve({ data: null })
  ]);

  let roleDetails: unknown = null;

  if (ctx.role === "teacher" && ctx.schoolId) {
    roleDetails = (
      await supabase
        .from("teachers")
        .select("teacher_number,employment_status,hire_date,specialization")
        .eq("school_id", ctx.schoolId)
        .eq("profile_id", ctx.user.id)
        .maybeSingle()
    ).data;
  } else if (ctx.role === "student" && ctx.schoolId) {
    roleDetails = (
      await supabase
        .from("students")
        .select("student_number,admission_number,date_of_birth,gender,admission_date,status")
        .eq("school_id", ctx.schoolId)
        .eq("profile_id", ctx.user.id)
        .maybeSingle()
    ).data;
  } else if (ctx.role === "parent" && ctx.schoolId) {
    roleDetails = (
      await supabase
        .from("guardians")
        .select("occupation,address")
        .eq("school_id", ctx.schoolId)
        .eq("profile_id", ctx.user.id)
        .maybeSingle()
    ).data;
  }

  return (
    <DashboardShell
      schoolName={ctx.schoolName || "Platform Control Center"}
      roleLabel={ctx.role.replaceAll("_", " ")}
      title="Profile & Account"
      subtitle="Manage your personal information and account security"
      nav={navs[ctx.role] || ["Dashboard"]}
    >
      <AccountProfile
        profile={profile || { email: ctx.user.email }}
        role={ctx.role}
        roleDetails={roleDetails}
        school={school}
      />
    </DashboardShell>
  );
}
