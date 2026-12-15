import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

function validDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > 12_000) {
    return NextResponse.json({ error: "Student payload is too large." }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "A valid JSON request body is required." }, { status: 400 });
  }

  const firstName = String(body.first_name || "").trim();
  const lastName = String(body.last_name || "").trim();
  const studentNumber = String(body.student_number || "").trim();
  const admissionNumber = String(body.admission_number || "").trim() || String(body.student_number || "").trim();
  const dateOfBirth = body.date_of_birth ? String(body.date_of_birth) : null;
  const admissionDate = body.admission_date ? String(body.admission_date) : null;
  if (!firstName || !lastName || !studentNumber || !admissionNumber ||
      firstName.length > 100 || lastName.length > 100 ||
      studentNumber.length > 60 || (admissionNumber && admissionNumber.length > 60)) {
    return NextResponse.json({ error: "Valid first name, last name and student number are required." }, { status: 400 });
  }
  if ((dateOfBirth && !validDate(dateOfBirth)) || (admissionDate && !validDate(admissionDate))) {
    return NextResponse.json({ error: "Enter valid student date values." }, { status: 400 });
  }
  if (dateOfBirth && admissionDate && dateOfBirth > admissionDate) {
    return NextResponse.json({ error: "Date of birth cannot be after the admission date." }, { status: 400 });
  }

  const admin = createAdminClient();
  const payload = {
    school_id: ctx.schoolId,
    student_number: studentNumber,
    admission_number: admissionNumber,
    first_name: firstName,
    last_name: lastName,
    date_of_birth: dateOfBirth,
    admission_date: admissionDate,
    status: "active"
  };
  const { data: student, error: insertError } = await admin.from("students")
    .insert(payload)
    .select("id,student_number")
    .single();
  if (insertError || !student) return NextResponse.json({ error: "Unable to create student record." }, { status: 400 });

  const { error: auditError } = await admin.from("audit_logs").insert({
    school_id: ctx.schoolId,
    user_id: ctx.user.id,
    action: "create_student",
    entity_type: "student",
    entity_id: student.id,
    new_values: payload
  });
  if (auditError) {
    const rollback = await admin.from("students").delete().eq("id", student.id).eq("school_id", ctx.schoolId);
    return NextResponse.json({ error: rollback.error ? "Student audit failed and rollback requires reconciliation." : "Student record was rolled back because audit logging failed." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, student }, { status: 201 });
}
