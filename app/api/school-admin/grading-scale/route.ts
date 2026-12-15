import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

function parseBands(input: unknown) {
  if (!Array.isArray(input) || input.length < 2 || input.length > 15) {
    throw new Error("Provide between 2 and 15 grading bands.");
  }
  const bands = input.map((raw: any) => ({
    letter_grade: String(raw.letter_grade || "").trim().toUpperCase(),
    min_score: Number(raw.min_score),
    max_score: Number(raw.max_score),
    grade_point: raw.grade_point === null || raw.grade_point === "" || raw.grade_point === undefined ? null : Number(raw.grade_point),
    remark: String(raw.remark || "").trim() || null
  })).sort((a, b) => a.min_score - b.min_score);

  if (bands.some((b) => !b.letter_grade || !Number.isInteger(b.min_score) || !Number.isInteger(b.max_score)
    || b.min_score < 0 || b.max_score > 100 || b.min_score > b.max_score
    || (b.grade_point !== null && (!Number.isFinite(b.grade_point) || b.grade_point < 0 || b.grade_point > 5)))) {
    throw new Error("Each band needs a grade, whole-number minimum and maximum from 0 to 100, and an optional grade point from 0 to 5.");
  }
  if (new Set(bands.map((b) => b.letter_grade)).size !== bands.length) {
    throw new Error("Each letter grade must be unique.");
  }
  if (bands[0].min_score !== 0 || bands[bands.length - 1].max_score !== 100) {
    throw new Error("The grading bands must cover the full range from 0 to 100.");
  }
  for (let i = 1; i < bands.length; i++) {
    if (bands[i].min_score !== bands[i - 1].max_score + 1) {
      throw new Error("Grading bands must be continuous, with no gaps or overlaps.");
    }
  }
  return bands;
}

export async function GET() {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const admin = createAdminClient();
  const { data, error } = await admin.from("grading_scales")
    .select("id,name,status,is_default,created_at,grade_bands(id,letter_grade,min_score,max_score,grade_point,remark)")
    .eq("school_id", ctx.schoolId)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ scales: data || [] });
}

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const body = await request.json();
  const name = String(body.name || "").trim();
  if (name.length < 2 || name.length > 80) {
    return NextResponse.json({ error: "Scale name must be between 2 and 80 characters." }, { status: 400 });
  }
  let bands;
  try { bands = parseBands(body.bands); }
  catch (error: any) { return NextResponse.json({ error: error.message }, { status: 400 }); }

  const admin = createAdminClient();
  const { data: scale, error: scaleError } = await admin.from("grading_scales").insert({
    school_id: ctx.schoolId, name, status: "active", is_default: false, created_by: ctx.user.id
  }).select("id").single();
  if (scaleError || !scale) return NextResponse.json({ error: scaleError?.message || "Unable to create grading scale." }, { status: 400 });

  const { error: bandError } = await admin.from("grade_bands").insert(
    bands.map((band) => ({ grading_scale_id: scale.id, ...band }))
  );
  if (bandError) {
    await admin.from("grading_scales").delete().eq("id", scale.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: bandError.message }, { status: 400 });
  }

  const { data: previousDefault } = await admin.from("grading_scales").select("id")
    .eq("school_id", ctx.schoolId).eq("is_default", true).eq("status", "active").maybeSingle();
  const { error: clearError } = await admin.from("grading_scales").update({ is_default: false })
    .eq("school_id", ctx.schoolId).eq("is_default", true);
  if (clearError) {
    await admin.from("grading_scales").delete().eq("id", scale.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: clearError.message }, { status: 400 });
  }
  const { error: defaultError } = await admin.from("grading_scales").update({ is_default: true })
    .eq("id", scale.id).eq("school_id", ctx.schoolId);
  if (defaultError) {
    if (previousDefault) {
      await admin.from("grading_scales").update({ is_default: true })
        .eq("id", previousDefault.id).eq("school_id", ctx.schoolId);
    }
    await admin.from("grading_scales").delete().eq("id", scale.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: defaultError.message }, { status: 400 });
  }

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "create_grading_scale",
    entity_type: "grading_scale",
    entity_id: scale.id,
    new_values: { name, bands },
    metadata: { is_default: true, band_count: bands.length }
  });
  if (auditError) {
    if (previousDefault) {
      await admin.from("grading_scales").update({ is_default: true }).eq("id", previousDefault.id).eq("school_id", ctx.schoolId);
    }
    await admin.from("grading_scales").delete().eq("id", scale.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: auditError.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, scale_id: scale.id });
}

export async function PATCH(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }
  const body = await request.json();
  const scaleId = String(body.scale_id || "");
  if (!scaleId) return NextResponse.json({ error: "Grading scale is required." }, { status: 400 });

  const admin = createAdminClient();
  const { data: target } = await admin.from("grading_scales").select("id,status")
    .eq("id", scaleId).eq("school_id", ctx.schoolId).maybeSingle();
  if (!target) return NextResponse.json({ error: "Grading scale not found." }, { status: 404 });
  if (target.status !== "active") return NextResponse.json({ error: "Only active grading scales can be made default." }, { status: 400 });

  const { data: previousDefault } = await admin.from("grading_scales").select("id")
    .eq("school_id", ctx.schoolId).eq("is_default", true).eq("status", "active").maybeSingle();
  const { error: clearError } = await admin.from("grading_scales").update({ is_default: false })
    .eq("school_id", ctx.schoolId).eq("is_default", true);
  if (clearError) return NextResponse.json({ error: clearError.message }, { status: 400 });
  const { error } = await admin.from("grading_scales").update({ is_default: true })
    .eq("id", scaleId).eq("school_id", ctx.schoolId);
  if (error) {
    if (previousDefault) {
      await admin.from("grading_scales").update({ is_default: true })
        .eq("id", previousDefault.id).eq("school_id", ctx.schoolId);
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "set_default_grading_scale",
    entity_type: "grading_scale",
    entity_id: scaleId,
    old_values: { default_scale_id: previousDefault?.id || null },
    new_values: { default_scale_id: scaleId }
  });
  if (auditError) {
    await admin.from("grading_scales").update({ is_default: false }).eq("id", scaleId).eq("school_id", ctx.schoolId);
    if (previousDefault) {
      await admin.from("grading_scales").update({ is_default: true }).eq("id", previousDefault.id).eq("school_id", ctx.schoolId);
    }
    return NextResponse.json({ error: auditError.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
