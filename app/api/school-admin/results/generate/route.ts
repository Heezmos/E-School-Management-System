import { NextResponse } from "next/server";
import { getPrimaryRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request:Request){
 const ctx=await getPrimaryRole();if(ctx.role!=="school_admin"||!ctx.schoolId)return NextResponse.json({error:"School Admin access required."},{status:403});
 const b=await request.json();const {academic_year_id,term_id,class_id}=b;if(!academic_year_id||!term_id||!class_id)return NextResponse.json({error:"Academic year, term and class are required."},{status:400});const admin=createAdminClient();
 const [classResult,termResult]=await Promise.all([admin.from("classes").select("id,academic_year_id,status").eq("id",class_id).eq("school_id",ctx.schoolId).maybeSingle(),admin.from("terms").select("id,academic_year_id").eq("id",term_id).eq("school_id",ctx.schoolId).maybeSingle()]);if(classResult.error||termResult.error)return NextResponse.json({error:"Unable to validate the selected class and term."},{status:500});const klass=classResult.data,term=termResult.data;
 if(!klass||klass.status!=="active"||klass.academic_year_id!==academic_year_id||!term||term.academic_year_id!==academic_year_id)return NextResponse.json({error:"Class or term does not belong to the selected academic year."},{status:400});
 const {data:enrollments,error:enrollmentError}=await admin.from("student_enrollments").select("student_id").eq("school_id",ctx.schoolId).eq("academic_year_id",academic_year_id).eq("class_id",class_id).eq("enrollment_status","active");if(enrollmentError)return NextResponse.json({error:"Unable to load active class enrollments."},{status:500});const studentIds=(enrollments||[]).map(e=>e.student_id);if(!studentIds.length)return NextResponse.json({error:"No active students are enrolled in this class."},{status:400});
 const {data:assessments,error:assessmentError}=await admin.from("assessments").select("id,subject_id,weight_percentage,status").eq("school_id",ctx.schoolId).eq("academic_year_id",academic_year_id).eq("term_id",term_id).eq("class_id",class_id).eq("status","published");if(assessmentError)return NextResponse.json({error:"Unable to load published assessments."},{status:500});if(!assessments?.length)return NextResponse.json({error:"No published assessments exist for this class and term."},{status:400});
 const subjectIds=[...new Set(assessments.map(a=>a.subject_id))];for(const subjectId of subjectIds){const total=assessments.filter(a=>a.subject_id===subjectId).reduce((s,a)=>s+Number(a.weight_percentage||0),0);if(Math.abs(total-100)>0.01)return NextResponse.json({error:`Published assessment weights for one or more subjects must total 100%. Current total: ${total}%.`},{status:400});}
 const assessmentIds=assessments.map(a=>a.id);const byAssessment=new Map(assessments.map(a=>[a.id,a]));const {data:scores,error:scoreError}=await admin.from("student_scores").select("assessment_id,student_id,weighted_score").eq("school_id",ctx.schoolId).in("assessment_id",assessmentIds).in("student_id",studentIds);if(scoreError)return NextResponse.json({error:"Unable to load student assessment scores."},{status:500});
 const expected=assessmentIds.length*studentIds.length;if((scores||[]).length!==expected)return NextResponse.json({error:`Result generation requires complete published assessment data (${(scores||[]).length}/${expected} scores available).`},{status:400});
 const {data:scale,error:scaleError}=await admin.from("grading_scales").select("id").eq("school_id",ctx.schoolId).eq("status","active").order("is_default",{ascending:false}).limit(1).maybeSingle();if(scaleError)return NextResponse.json({error:"Unable to load the active grading scale."},{status:500});if(!scale)return NextResponse.json({error:"Configure an active grading scale before generating results."},{status:400});const {data:bands,error:bandError}=await admin.from("grade_bands").select("id,letter_grade,min_score,max_score").eq("grading_scale_id",scale.id).order("min_score",{ascending:false});if(bandError)return NextResponse.json({error:"Unable to load grading bands."},{status:500});if(!bands?.length)return NextResponse.json({error:"The active grading scale has no grade bands."},{status:400});
 const grouped=new Map<string,{student_id:string,subject_id:string,weighted:number,totalWeight:number}>();for(const sc of scores||[]){const a:any=byAssessment.get(sc.assessment_id);if(!a)continue;const key=`${sc.student_id}:${a.subject_id}`;const row=grouped.get(key)||{student_id:sc.student_id,subject_id:a.subject_id,weighted:0,totalWeight:0};row.weighted+=Number(sc.weighted_score||0);row.totalWeight+=Number(a.weight_percentage||0);grouped.set(key,row);}
 for(const studentId of studentIds){for(const subjectId of subjectIds){if(!grouped.has(`${studentId}:${subjectId}`))return NextResponse.json({error:"A student is missing scores for one or more subjects; no results were written."},{status:400});}}const {data:existingCards,error:cardsError}=await admin.from("report_cards").select("id,status").eq("school_id",ctx.schoolId).eq("academic_year_id",academic_year_id).eq("term_id",term_id).eq("class_id",class_id).in("student_id",studentIds);
 if(cardsError)return NextResponse.json({error:"Unable to check existing report cards."},{status:500});
 if((existingCards||[]).length)return NextResponse.json({error:"Report cards already exist for this class and term. Use a controlled correction workflow rather than regenerating over existing records."},{status:409});
 const {data:existingResults,error:existingResultsError}=await admin.from("student_subject_results").select("id").eq("school_id",ctx.schoolId).eq("academic_year_id",academic_year_id).eq("term_id",term_id).eq("class_id",class_id).in("student_id",studentIds);
 if(existingResultsError)return NextResponse.json({error:"Unable to check existing subject results."},{status:500});
 if((existingResults||[]).length)return NextResponse.json({error:"Subject results already exist for this class and term. A correction workflow is required."},{status:409});
 const now=new Date().toISOString();
 const resultRows=[...grouped.values()].map(x=>{const pct=x.totalWeight?x.weighted/x.totalWeight*100:0;const band=bands.find((g:any)=>pct>=Number(g.min_score)&&pct<=Number(g.max_score));return{school_id:ctx.schoolId,student_id:x.student_id,academic_year_id,term_id,class_id,subject_id:x.subject_id,total_weighted_score:x.weighted,percentage:pct,grade_band_id:band?.id||null,status:"calculated",calculated_at:now,updated_at:now}});
 if(resultRows.some(r=>!r.grade_band_id))return NextResponse.json({error:"The grading scale does not cover every calculated percentage."},{status:400});
 const insertedResultIds:string[]=[];
 const insertedCardIds:string[]=[];
 const rollback=async()=>{
   let failed=false;
   if(insertedCardIds.length){
     const child=await admin.from("report_card_subjects").delete().in("report_card_id",insertedCardIds);
     if(child.error)failed=true;
     const cards=await admin.from("report_cards").delete().eq("school_id",ctx.schoolId).in("id",insertedCardIds);
     if(cards.error)failed=true;
   }
   if(insertedResultIds.length){
     const results=await admin.from("student_subject_results").delete().eq("school_id",ctx.schoolId).in("id",insertedResultIds);
     if(results.error)failed=true;
   }
   return !failed;
 };
 for(const row of resultRows){
   const write=await admin.from("student_subject_results").insert(row).select("id").single();
   if(write.error||!write.data){
     const restored=await rollback();
     return NextResponse.json({error:restored?"Unable to save subject results. All records created by this attempt were rolled back.":"Subject-result creation failed and rollback was incomplete. Reconciliation is required."},{status:500});
   }
   insertedResultIds.push(write.data.id);
 }
 for(const student_id of studentIds){
   const mine=resultRows.filter(r=>r.student_id===student_id);
   const overall=mine.reduce((s,r)=>s+Number(r.percentage),0)/mine.length;
   const band=bands.find((g:any)=>overall>=Number(g.min_score)&&overall<=Number(g.max_score));
   if(!band){
     const restored=await rollback();
     return NextResponse.json({error:restored?"Overall percentage is not covered by the grading scale; generated records were rolled back.":"Grading validation failed and rollback was incomplete. Reconciliation is required."},{status:500});
   }
   const cardPatch={overall_percentage:overall,overall_grade:band.letter_grade,status:"generated",generated_at:now,approved_at:null,approved_by:null,published_at:null,updated_at:now};
   const ins=await admin.from("report_cards").insert({school_id:ctx.schoolId,student_id,academic_year_id,term_id,class_id,...cardPatch}).select("id").single();
   if(ins.error||!ins.data){
     const restored=await rollback();
     return NextResponse.json({error:restored?"Unable to create a report card. All records created by this attempt were rolled back.":"Report-card creation failed and rollback was incomplete. Reconciliation is required."},{status:500});
   }
   insertedCardIds.push(ins.data.id);
   const subs=mine.map(r=>{const gb=bands.find((g:any)=>g.id===r.grade_band_id);return{report_card_id:ins.data.id,subject_id:r.subject_id,percentage:r.percentage,grade:gb?.letter_grade||null}});
   const subWrite=await admin.from("report_card_subjects").insert(subs);
   if(subWrite.error){
     const restored=await rollback();
     return NextResponse.json({error:restored?"Unable to save report-card subjects. All records created by this attempt were rolled back.":"Report-card subject creation failed and rollback was incomplete. Reconciliation is required."},{status:500});
   }
 }
 const audit=await admin.from("audit_logs").insert({school_id:ctx.schoolId,user_id:ctx.user.id,action:"generate_term_results",entity_type:"class",entity_id:class_id,new_values:{academic_year_id,term_id,students:studentIds.length,subjects:resultRows.length,assessments:assessmentIds.length}});
 if(audit.error){
   const restored=await rollback();
   return NextResponse.json({error:restored?"Results were rolled back because the audit event failed.":"Results audit failed and rollback was incomplete. Reconciliation is required."},{status:500});
 }
 return NextResponse.json({ok:true,students:studentIds.length,subjects:resultRows.length});
}
