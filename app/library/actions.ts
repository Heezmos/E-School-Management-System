"use server";

import { redirect } from "next/navigation";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

async function managerContext() {
  const ctx = await getPrimaryRole();
  if (!ctx.role || !["super_admin", "school_admin"].includes(ctx.role)) redirect("/library?error=not_authorized");
  return { ctx, supabase: await createClient() };
}


async function assertManagedResource(db: any, id: string, ctx: Awaited<ReturnType<typeof getPrimaryRole>>) {
  const { data, error } = await db.from("library_resources").select("id,school_id").eq("id", id).maybeSingle();
  if (error || !data || (ctx.role === "school_admin" && data.school_id !== ctx.schoolId)) {
    redirect("/library?error=not_authorized");
  }
  return data as { id: string; school_id: string | null };
}

function resourceId(formData: FormData) {
  const id = String(formData.get("resource_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/library?error=validation");
  return id;
}

export async function createLibraryResource(formData: FormData) {
  const { ctx, supabase } = await managerContext();
  const title = String(formData.get("title") || "").trim().slice(0, 300);
  const subject = String(formData.get("subject") || "").trim().slice(0, 120);
  const resourceType = String(formData.get("resource_type") || "other");
  const yearRaw = String(formData.get("publication_year") || "").trim();
  const year = yearRaw ? Number(yearRaw) : null;
  const externalRaw = String(formData.get("external_url") || "").trim().slice(0, 1000);
  let externalUrl: string | null = null;
  if (externalRaw) { try { const parsed = new URL(externalRaw); if (!["http:","https:"].includes(parsed.protocol)) throw new Error("Invalid protocol"); externalUrl = parsed.toString(); } catch { redirect("/library?error=validation"); } }
  const allowed = ["textbook","journal_article","past_paper","thesis","report","lecture_notes","ebook","course_material","other"];
  if (title.length < 2 || subject.length < 2 || !allowed.includes(resourceType) || (year !== null && (!Number.isInteger(year) || year < 1400 || year > 2200))) redirect("/library?error=validation");
  const db = supabase as any;
  const { error } = await db.from("library_resources").insert({
    school_id: ctx.role === "super_admin" ? null : ctx.schoolId,
    title, subject, resource_type: resourceType, publication_year: year, external_url: externalUrl,
    abstract: String(formData.get("abstract") || "").trim().slice(0, 10000),
    authors: String(formData.get("authors") || "").split(",").map(v => v.trim()).filter(Boolean).slice(0, 20),
    publisher: String(formData.get("publisher") || "").trim().slice(0, 200) || null,
    language: String(formData.get("language") || "English").trim().slice(0, 60) || "English",
    country_focus: String(formData.get("country_focus") || "").trim().slice(0, 100) || null,
    level: String(formData.get("level") || "").trim().slice(0, 80) || null,
    tags: String(formData.get("tags") || "").split(",").map(v => v.trim()).filter(Boolean).slice(0, 30),
    rights_status: "pending_review", access_level: "metadata_only", is_open_access: false,
    status: "draft", created_by: ctx.user.id
  });
  if (error) redirect("/library?error=save_failed");
  redirect("/library?success=created");
}

export async function updateLibraryResource(formData: FormData) {
  const { ctx, supabase } = await managerContext();
  const id = resourceId(formData);
  await assertManagedResource(supabase as any, id, ctx);
  const title = String(formData.get("title") || "").trim().slice(0, 300);
  const subject = String(formData.get("subject") || "").trim().slice(0, 120);
  const abstract = String(formData.get("abstract") || "").trim().slice(0, 10000);
  const externalRaw = String(formData.get("external_url") || "").trim().slice(0, 1000);
  let externalUrl: string | null = null;
  if (externalRaw) {
    try { const parsed = new URL(externalRaw); if (!["http:","https:"].includes(parsed.protocol)) throw new Error("Invalid URL"); externalUrl = parsed.toString(); }
    catch { redirect("/library?error=validation"); }
  }
  const yearRaw = String(formData.get("publication_year") || "").trim();
  const year = yearRaw ? Number(yearRaw) : null;
  if (title.length < 2 || subject.length < 2 || (year !== null && (!Number.isInteger(year) || year < 1400 || year > 2200))) redirect("/library?error=validation");
  const { error } = await (supabase as any).from("library_resources").update({
    title, subject, abstract, external_url: externalUrl,
    authors: String(formData.get("authors") || "").split(",").map(v => v.trim()).filter(Boolean).slice(0, 20),
    publisher: String(formData.get("publisher") || "").trim().slice(0, 200) || null,
    publication_year: year,
    language: String(formData.get("language") || "English").trim().slice(0, 60) || "English",
    level: String(formData.get("level") || "").trim().slice(0, 80) || null,
    tags: String(formData.get("tags") || "").split(",").map(v => v.trim()).filter(Boolean).slice(0, 30),
    updated_at: new Date().toISOString()
  }).eq("id", id);
  if (error) redirect("/library?error=update_failed");
  redirect("/library?success=updated");
}

export async function reviewLibraryRights(formData: FormData) {
  const { ctx, supabase } = await managerContext();
  const id = resourceId(formData);
  const resource = await assertManagedResource(supabase as any, id, ctx);
  const rightsStatus = String(formData.get("rights_status") || "");
  const accessLevel = String(formData.get("access_level") || "");
  const evidence = String(formData.get("rights_evidence") || "").trim().slice(0, 2000);
  const open = formData.get("is_open_access") === "on";
  const rightsAllowed = ["pending_review","open_access_verified","licensed","permission_granted","metadata_only","restricted"].includes(rightsStatus);
  const accessAllowed = ["metadata_only","open","registered","institutional"].includes(accessLevel);
  if (!rightsAllowed || !accessAllowed) redirect("/library?error=validation");
  if (["open_access_verified","licensed","permission_granted"].includes(rightsStatus) && !evidence) redirect("/library?error=rights_evidence");
  if (rightsStatus === "open_access_verified" && (!open || accessLevel !== "open")) redirect("/library?error=rights_combination");
  if (rightsStatus === "metadata_only" && accessLevel !== "metadata_only") redirect("/library?error=rights_combination");
  const db = supabase as any;
  const { error } = await db.from("library_resources").update({
    rights_status: rightsStatus, access_level: accessLevel, rights_evidence: evidence || null,
    rights_reviewed_at: new Date().toISOString(), rights_reviewed_by: ctx.user.id,
    is_open_access: open, updated_at: new Date().toISOString()
  }).eq("id", id);
  if (error) redirect("/library?error=update_failed");
  redirect("/library?success=rights_reviewed");
}

export async function updateLibraryStatus(formData: FormData) {
  const { ctx, supabase } = await managerContext();
  const id = resourceId(formData);
  await assertManagedResource(supabase as any, id, ctx);
  const status = String(formData.get("status") || "");
  if (!["draft","in_review","published","archived"].includes(status)) redirect("/library?error=validation");
  const db = supabase as any;
  const { data: resource, error: readError } = await db.from("library_resources")
    .select("id,rights_status,access_level,is_open_access,rights_evidence,rights_reviewed_at")
    .eq("id", id).maybeSingle();
  if (readError || !resource) redirect("/library?error=update_failed");
  if (status === "published") {
    const metadataOnly = resource.rights_status === "metadata_only" && resource.access_level === "metadata_only";
    const openApproved = resource.rights_status === "open_access_verified" && resource.access_level === "open" && resource.is_open_access;
    const registered = ["open_access_verified","licensed","permission_granted"].includes(resource.rights_status) && resource.access_level === "registered";
    const institutional = ["licensed","permission_granted"].includes(resource.rights_status) && resource.access_level === "institutional";
    if (!(metadataOnly || openApproved || registered || institutional) || (!metadataOnly && (!resource.rights_evidence?.trim() || !resource.rights_reviewed_at))) redirect("/library?error=rights_required");
  }
  const { error } = await db.from("library_resources").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) redirect("/library?error=update_failed");
  redirect("/library?success=updated");
}

export async function uploadLibraryFile(formData: FormData) {
  const { ctx, supabase } = await managerContext();
  const id = resourceId(formData);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size < 1 || file.size > 50 * 1024 * 1024) redirect("/library?error=file_validation");
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  const allowed: Record<string,string> = {
    pdf: "application/pdf", epub: "application/epub+zip", txt: "text/plain",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  };
  if (!allowed[ext] || (file.type && file.type !== allowed[ext])) redirect("/library?error=file_type");
  const db = supabase as any;
  const { data: resource, error: readError } = await db.from("library_resources").select("id,school_id,storage_path").eq("id", id).maybeSingle();
  if (readError || !resource || (ctx.role === "school_admin" && resource.school_id !== ctx.schoolId)) redirect("/library?error=not_authorized");
  const path = id + "/" + crypto.randomUUID() + "." + ext;
  const { error: uploadError } = await supabase.storage.from("eschool-library").upload(path, file, {
    contentType: allowed[ext], upsert: false
  });
  if (uploadError) redirect("/library?error=file_upload");
  const { error: saveError } = await db.from("library_resources").update({
    storage_path: path, file_name: file.name.slice(0, 255), updated_at: new Date().toISOString()
  }).eq("id", id);
  if (saveError) {
    await supabase.storage.from("eschool-library").remove([path]);
    redirect("/library?error=file_save");
  }
  if (resource.storage_path) await supabase.storage.from("eschool-library").remove([resource.storage_path]);
  redirect("/library?success=file_uploaded");
}

export async function toggleSavedLibraryResource(formData: FormData) {
  const { ctx, supabase } = await managerContextForLearner();
  const id = resourceId(formData);
  const db = supabase as any;
  const { data: existing } = await db.from("library_saved_resources").select("id").eq("user_id", ctx.user.id).eq("resource_id", id).maybeSingle();
  if (existing) await db.from("library_saved_resources").delete().eq("id", existing.id);
  else await db.from("library_saved_resources").insert({ user_id: ctx.user.id, resource_id: id });
  redirect("/library");
}

async function managerContextForLearner() {
  const ctx = await getPrimaryRole();
  if (!ctx.role) redirect("/login");
  return { ctx, supabase: await createClient() };
}

export async function updateLibraryProgress(formData: FormData) {
  const { ctx, supabase } = await managerContextForLearner();
  const id = resourceId(formData);
  const raw = Number(formData.get("progress_percent"));
  const percent = Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : 0;
  const db = supabase as any;
  const { error } = await db.from("library_resource_progress").upsert({
    user_id: ctx.user.id, resource_id: id, progress_percent: percent,
    last_opened_at: new Date().toISOString(), updated_at: new Date().toISOString()
  }, { onConflict: "user_id,resource_id" });
  if (error) redirect(`/library/${id}?error=progress`);
  redirect(`/library/${id}?success=progress`);
}
