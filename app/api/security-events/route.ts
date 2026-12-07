import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const PUBLIC_ACTIONS = new Set(["login_failed"]);
const AUTH_ACTIONS = new Set(["login_success", "logout", "password_changed", "password_recovered"]);
const MAX_BODY_BYTES = 2048;

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body is too large." }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid event payload." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";
  if (!PUBLIC_ACTIONS.has(action) && !AUTH_ACTIONS.has(action)) {
    return NextResponse.json({ error: "Unsupported security event." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && !PUBLIC_ACTIONS.has(action)) {
    return NextResponse.json({ error: "Unauthorized security event." }, { status: 401 });
  }

  const admin = createAdminClient();

  // Failed-login reporting is public by design, so enforce a shared atomic
  // database limit. Store only an HMAC bucket identifier, never the raw IP.
  if (action === "login_failed") {
    const forwarded = request.headers.get("x-forwarded-for");
    const ip = forwarded?.split(",")[0]?.trim();
    if (!ip || ip.length > 128) {
      return NextResponse.json({ error: "Unable to identify request source." }, { status: 503 });
    }

    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret) {
      return NextResponse.json({ error: "Security event protection is unavailable." }, { status: 503 });
    }
    const bucketKey = createHmac("sha256", secret).update(ip).digest("hex");
    const { data: allowed, error: rateLimitError } = await admin
      .schema("eschool")
      .rpc("consume_api_rate_limit", {
        p_bucket_key: bucketKey,
        p_limit: 8,
        p_window_seconds: 900
      });

    if (rateLimitError || typeof allowed !== "boolean") {
      return NextResponse.json({ error: "Security event protection is unavailable." }, { status: 503 });
    }
    if (!allowed) {
      return NextResponse.json({ error: "Too many failed-login events. Try again later." }, {
        status: 429,
        headers: { "Retry-After": "900" }
      });
    }
  }

  let schoolId: string | null = null;
  if (user) {
    const { data: roles, error: roleError } = await supabase
      .from("user_school_roles")
      .select("school_id")
      .eq("user_id", user.id)
      .eq("is_active", true);
    if (roleError) {
      return NextResponse.json({ error: "Unable to resolve authenticated school context." }, { status: 500 });
    }
    const schoolIds = [...new Set((roles || []).map((r: { school_id: string | null }) => r.school_id).filter(Boolean))];
    schoolId = schoolIds.length === 1 ? schoolIds[0] : null;
  }

  const agent = (request.headers.get("user-agent") || "").slice(0, 300);
  const suppliedEmail = typeof body.email === "string" ? body.email : "";
  const candidateEmail = String(user?.email || (action === "login_failed" ? suppliedEmail : ""))
    .trim().toLowerCase().slice(0, 320);
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail) ? candidateEmail : null;

  const { error } = await admin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: user?.id || null,
    action,
    entity_type: "authentication",
    entity_id: user?.id || null,
    new_values: { email, user_agent: agent, source: "e_school_web" },
    reason: "Automatically recorded authentication security event"
  });

  if (error) return NextResponse.json({ error: "Unable to record security event." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
