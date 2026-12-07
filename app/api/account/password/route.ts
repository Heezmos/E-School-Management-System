import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

export async function PATCH(request: Request) {
  const { supabase, user } = await requireUser();
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const password = String(body.password || "");
  if (password.length < 12) {
    return NextResponse.json({ error: "Password must contain at least 12 characters." }, { status: 400 });
  }
  if (password.length > 128) {
    return NextResponse.json({ error: "Password is too long." }, { status: 400 });
  }

  // Preserve existing profile metadata while clearing the forced-change
  // workflow flag. The flag is not used for authorization or RLS.
  const userMetadata = {
    ...(user.user_metadata || {}),
    must_change_password: false
  };
  const { data, error } = await supabase.auth.updateUser({
    password,
    data: userMetadata
  });
  if (error || !data.user) {
    return NextResponse.json({ error: "Unable to update password. Please retry." }, { status: 400 });
  }

  return NextResponse.json({ ok: true, password_change_required: false });
}
