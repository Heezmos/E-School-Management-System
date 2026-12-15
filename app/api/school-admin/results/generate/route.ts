import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const ctx = await getPrimaryRole();
  if (ctx.role !== "school_admin" || !ctx.schoolId) {
    return NextResponse.json({ error: "School Admin access required." }, { status: 403 });
  }

  const body = await request.json();
  const { academic_year_id, term_id, class_id } = body;
  if (!academic_year_id || !term_id || !class_id) {
    return NextResponse.json({ error: "Academic year, term and class are required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const [{ data: klass, error: classError }, { data: term, error: termError }] = await Promise.all([
    admin.from("classes").select("id,academic_year_id,status")
      .eq("id", class_id).eq("school_id", ctx.schoolId).maybeSingle(),
    admin.from("terms").select("id,academic_year_id,start_date,end_date")
      .eq("id", term_id).eq("school_id", ctx.schoolId).maybeSingle()
  ]);
  if (classError || termError) {
    return NextResponse.json({ error: classError?.message || termError?.message || "Unable to verify class and term." }, { status: 400 });
  }
  if (!klass || klass.academic_year_id !== academic_year_id || !term || term.academic_year_id !== academic_year_id) {
    return NextResponse.json({ error: "Class or term does not belong to the selected academic year." }, { status: 400 });
  }
  if (klass.status !== "active") {
    return NextResponse.json({ error: "Results can only be generated for an active class." }, { status: 400 });
  }

  const { data: enrollments, error: enrollmentError } = await admin.from("student_enrollments")
    .select("student_id").eq("school_id", ctx.schoolId).eq("academic_year_id", academic_year_id)
    .eq("class_id", class_id).eq("enrollment_status", "active");
  if (enrollmentError) return NextResponse.json({ error: enrollmentError.message }, { status: 400 });
  const studentIds = [...new Set((enrollments || []).map((row) => row.student_id))];
  if (!studentIds.length) return NextResponse.json({ error: "No active students are enrolled in this class." }, { status: 400 });

  const { data: assessments, error: assessmentError } = await admin.from("assessments")
    .select("id,subject_id,weight_percentage,status")
    .eq("school_id", ctx.schoolId).eq("academic_year_id", academic_year_id)
    .eq("term_id", term_id).eq("class_id", class_id).eq("status", "published");
  if (assessmentError) return NextResponse.json({ error: assessmentError.message }, { status: 400 });
  if (!assessments?.length) return NextResponse.json({ error: "No published assessments exist for this class and term." }, { status: 400 });
  if (assessments.some((assessment) => !assessment.subject_id)) {
    return NextResponse.json({ error: "Every published assessment must be assigned to a subject." }, { status: 400 });
  }

  const subjectIds = [...new Set(assessments.flatMap((assessment) => assessment.subject_id ? [assessment.subject_id] : []))];
  for (const subjectId of subjectIds) {
    const total = assessments.filter((assessment) => assessment.subject_id === subjectId)
      .reduce((sum, assessment) => sum + Number(assessment.weight_percentage || 0), 0);
    if (Math.abs(total - 100) > 0.01) {
      return NextResponse.json({ error: `Published assessment weights for each subject must total 100%. Current total for a subject: ${total}%.` }, { status: 400 });
    }
  }

  const assessmentIds = assessments.map((assessment) => assessment.id);
  const assessmentById = new Map(assessments.map((assessment) => [assessment.id, assessment]));
  const { data: scores, error: scoreError } = await admin.from("student_scores")
    .select("assessment_id,student_id,weighted_score")
    .eq("school_id", ctx.schoolId).in("assessment_id", assessmentIds).in("student_id", studentIds);
  if (scoreError) return NextResponse.json({ error: scoreError.message }, { status: 400 });

  const expectedScoreCount = assessmentIds.length * studentIds.length;
  const scoreKeys = new Set((scores || []).map((score) => `${score.assessment_id}:${score.student_id}`));
  if ((scores || []).length !== expectedScoreCount || scoreKeys.size !== expectedScoreCount) {
    return NextResponse.json({
      error: `Result generation requires exactly one score for every student in every published assessment (${scoreKeys.size}/${expectedScoreCount} complete).`
    }, { status: 400 });
  }

  const { data: scale, error: scaleError } = await admin.from("grading_scales")
    .select("id").eq("school_id", ctx.schoolId).eq("status", "active").eq("is_default", true).maybeSingle();
  if (scaleError) return NextResponse.json({ error: scaleError.message }, { status: 400 });
  if (!scale) return NextResponse.json({ error: "Set an active default grading scale before generating results." }, { status: 400 });

  const { data: bands, error: bandsError } = await admin.from("grade_bands")
    .select("id,letter_grade,min_score,max_score")
    .eq("grading_scale_id", scale.id).order("min_score", { ascending: true });
  if (bandsError) return NextResponse.json({ error: bandsError.message }, { status: 400 });
  if (!bands?.length) return NextResponse.json({ error: "The default grading scale has no grade bands." }, { status: 400 });

  const grouped = new Map<string, { student_id: string; subject_id: string; weighted: number; totalWeight: number }>();
  for (const score of scores || []) {
    const assessment = assessmentById.get(score.assessment_id);
    if (!assessment) continue;
    const subjectId = assessment.subject_id;
    if (!subjectId) continue;
    const key = `${score.student_id}:${subjectId}`;
    const row = grouped.get(key) || { student_id: score.student_id, subject_id: subjectId, weighted: 0, totalWeight: 0 };
    row.weighted += Number(score.weighted_score || 0);
    row.totalWeight += Number(assessment.weight_percentage || 0);
    grouped.set(key, row);
  }

  const now = new Date().toISOString();
  const resultRows = [...grouped.values()].map((row) => {
    const percentage = row.totalWeight ? Number((row.weighted / row.totalWeight * 100).toFixed(2)) : 0;
    const band = bands.find((item) => percentage >= Number(item.min_score) && percentage <= Number(item.max_score));
    return {
      student_id: row.student_id,
      subject_id: row.subject_id,
      total_weighted_score: Number(row.weighted.toFixed(2)),
      percentage,
      grade_band_id: band?.id || null
    };
  });
  if (resultRows.length !== studentIds.length * subjectIds.length || resultRows.some((row) => !row.grade_band_id)) {
    return NextResponse.json({ error: "The grading scale does not cover all calculated subject results, or a student is missing a subject result." }, { status: 400 });
  }

  const { data: protectedCards, error: protectedError } = await admin.from("report_cards")
    .select("id,status").eq("school_id", ctx.schoolId).eq("academic_year_id", academic_year_id)
    .eq("term_id", term_id).eq("class_id", class_id).in("status", ["approved", "published"]);
  if (protectedError) return NextResponse.json({ error: protectedError.message }, { status: 400 });
  if (protectedCards?.length) {
    return NextResponse.json({ error: "This class already has approved or published report cards. Use a controlled correction workflow instead of regenerating them." }, { status: 409 });
  }

  const { data: sessions, error: sessionError } = await admin.from("attendance_sessions")
    .select("id").eq("school_id", ctx.schoolId).eq("academic_year_id", academic_year_id)
    .eq("term_id", term_id).eq("class_id", class_id).eq("status", "submitted");
  if (sessionError) return NextResponse.json({ error: sessionError.message }, { status: 400 });

  const sessionIds = (sessions || []).map((session) => session.id);
  let attendanceRows: { attendance_session_id: string; student_id: string; status: string }[] = [];
  if (sessionIds.length) {
    const { data, error } = await admin.from("attendance_records")
      .select("attendance_session_id,student_id,status")
      .eq("school_id", ctx.schoolId).in("attendance_session_id", sessionIds).in("student_id", studentIds);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    attendanceRows = (data || []) as typeof attendanceRows;
  }

  const attendanceKeys = new Set(attendanceRows.map((row) => `${row.attendance_session_id}:${row.student_id}`));
  const attendanceIsComplete = sessionIds.length > 0
    && attendanceRows.length === sessionIds.length * studentIds.length
    && attendanceKeys.size === attendanceRows.length;
  const attendanceByStudent = new Map<string, { attended: number; eligible: number }>();
  if (attendanceIsComplete) {
    for (const row of attendanceRows) {
      if (row.status === "excused") continue;
      const stats = attendanceByStudent.get(row.student_id) || { attended: 0, eligible: 0 };
      stats.eligible += 1;
      if (row.status === "present" || row.status === "late") stats.attended += 1;
      attendanceByStudent.set(row.student_id, stats);
    }
  }

  const subjectPositions = new Map<string, number>();
  for (const subjectId of subjectIds) {
    const ranked = resultRows.filter((row) => row.subject_id === subjectId)
      .sort((a, b) => b.percentage - a.percentage);
    let previousScore: number | null = null;
    let rank = 0;
    ranked.forEach((row, index) => {
      if (previousScore === null || row.percentage !== previousScore) rank = index + 1;
      subjectPositions.set(`${row.student_id}:${row.subject_id}`, rank);
      previousScore = row.percentage;
    });
  }

  const overallRows = studentIds.map((studentId) => {
    const mine = resultRows.filter((row) => row.student_id === studentId);
    const overall = Number((mine.reduce((sum, row) => sum + row.percentage, 0) / mine.length).toFixed(2));
    const band = bands.find((item) => overall >= Number(item.min_score) && overall <= Number(item.max_score));
    const attendance = attendanceByStudent.get(studentId);
    const attendancePercentage = attendance && attendance.eligible
      ? Number((attendance.attended / attendance.eligible * 100).toFixed(2))
      : null;
    return { student_id: studentId, overall_percentage: overall, overall_grade: band?.letter_grade || null, attendance_percentage: attendancePercentage };
  });
  if (overallRows.some((row) => !row.overall_grade)) {
    return NextResponse.json({ error: "The grading scale does not cover one or more overall report card averages." }, { status: 400 });
  }

  const rankedOverall = [...overallRows].sort((a, b) => b.overall_percentage - a.overall_percentage);
  const classPositions = new Map<string, number>();
  let previousOverall: number | null = null;
  let classRank = 0;
  rankedOverall.forEach((row, index) => {
    if (previousOverall === null || row.overall_percentage !== previousOverall) classRank = index + 1;
    classPositions.set(row.student_id, classRank);
    previousOverall = row.overall_percentage;
  });

  const reportCardRows = overallRows.map((row) => ({
    ...row,
    class_position: classPositions.get(row.student_id) || null
  }));
  const subjectRows = resultRows.map((row) => ({
    student_id: row.student_id,
    subject_id: row.subject_id,
    percentage: row.percentage,
    grade: bands.find((band) => band.id === row.grade_band_id)?.letter_grade || null,
    position: subjectPositions.get(`${row.student_id}:${row.subject_id}`) || null
  }));

  const { data: persisted, error: persistError } = await admin.rpc("persist_term_results", {
    p_school_id: ctx.schoolId,
    p_academic_year_id: academic_year_id,
    p_term_id: term_id,
    p_class_id: class_id,
    p_results: resultRows,
    p_report_cards: reportCardRows,
    p_report_card_subjects: subjectRows,
    p_actor_id: ctx.user.id
  });
  if (persistError) return NextResponse.json({ error: persistError.message }, { status: 400 });

  return NextResponse.json({
    ok: true,
    students: studentIds.length,
    subjects: resultRows.length,
    attendance_calculated: attendanceIsComplete,
    persisted
  });
}
