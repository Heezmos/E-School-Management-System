import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const ctx = await getPrimaryRole();
  if (!ctx.role) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid resource" }, { status: 400 });
  const supabase = await createClient();
  const db = supabase as any;
  const { data: resource, error } = await db.from("library_resources")
    .select("id,school_id,status,rights_status,access_level,rights_evidence,rights_reviewed_at,storage_path,file_name")
    .eq("id", id).maybeSingle();
  if (error || !resource || resource.status !== "published" || !resource.storage_path ||
      !["open_access_verified","licensed","permission_granted"].includes(resource.rights_status) ||
      !["open","registered","institutional"].includes(resource.access_level) ||
      !resource.rights_evidence || !resource.rights_reviewed_at) {
    return NextResponse.json({ error: "This resource is not available for download." }, { status: 404 });
  }
  if (resource.school_id && ctx.role !== "super_admin" && ctx.schoolId !== resource.school_id) {
    return NextResponse.json({ error: "This resource is not available to your school." }, { status: 403 });
  }
  if (resource.access_level === "institutional" && (!resource.school_id || (ctx.role !== "super_admin" && ctx.schoolId !== resource.school_id))) {
    return NextResponse.json({ error: "Institutional resources are restricted to their owning school." }, { status: 403 });
  }
  const preview = new URL(request.url).searchParams.get("preview") === "1";
  if (preview && !resource.file_name?.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json({ error: "In-browser preview is available for PDF documents." }, { status: 415 });
  }
  const { data, error: signedError } = await supabase.storage.from("eschool-library")
    .createSignedUrl(resource.storage_path, 60, { download: preview ? false : (resource.file_name || true) });
  if (signedError || !data?.signedUrl) return NextResponse.json({ error: "Document access could not be created." }, { status: 403 });
  return NextResponse.redirect(data.signedUrl);
}
