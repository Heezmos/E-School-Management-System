import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.app_metadata?.must_change_password !== true) {
    return NextResponse.json({ error: "No first-login password change is pending." }, { status: 409 });
  }

  const body = await request.json().catch(() => null) as { password?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password : "";
  if (password.length < 8 || password.length > 128) {
    return NextResponse.json({ error: "Password must contain between 8 and 128 characters." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(user.id, {
    password,
    app_metadata: {
      ...(user.app_metadata || {}),
      must_change_password: false,
      password_changed_at: new Date().toISOString()
    }
  });

  if (error) {
    console.error("E-School first-login completion failed:", error.message);
    return NextResponse.json({ error: "Unable to complete secure account setup." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
