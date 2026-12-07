import {NextResponse} from "next/server";
import{getPrimaryRole}from"@/lib/auth";
import{createAdminClient}from"@/lib/supabase/admin";

export async function PATCH(request:Request){
 const ctx=await getPrimaryRole();if(ctx.role!=="school_admin"||!ctx.schoolId)return NextResponse.json({error:"School Admin access required."},{status:403});
 const b=await request.json().catch(()=>null);if(!b||typeof b!=="object")return NextResponse.json({error:"Invalid request body."},{status:400});const action=String(b.action||"");const admin=createAdminClient();const {data:card,error:cardError}=await admin.from("report_cards").select("id,status,student_id,academic_year_id,term_id,class_id,overall_percentage,overall_grade").eq("id",b.report_card_id).eq("school_id",ctx.schoolId).maybeSingle();if(cardError)return NextResponse.json({error:"Unable to load report card."},{status:500});if(!card)return NextResponse.json({error:"Report card not found."},{status:404});
 const {count:subjects,error:subjectError}=await admin.from("report_card_subjects").select("id",{count:"exact",head:true}).eq("report_card_id",card.id);if(subjectError)return NextResponse.json({error:"Unable to verify report-card subjects."},{status:500});if(!subjects)return NextResponse.json({error:"Report card has no subject results."},{status:400});
 let patch:any={};const now=new Date().toISOString();
 if(action==="approve"&&card.status==="generated")patch={status:"approved",approved_at:now,approved_by:ctx.user.id};
 else if(action==="publish"&&card.status==="approved")patch={status:"published",published_at:now};
 else return NextResponse.json({error:"Invalid report card action for its current status."},{status:400});
 const {data:changed,error:updateError}=await admin.from("report_cards").update(patch).eq("id",card.id).eq("school_id",ctx.schoolId).eq("status",card.status).select("id").maybeSingle();
 if(updateError)return NextResponse.json({error:"Unable to update report-card status."},{status:500});
 if(!changed)return NextResponse.json({error:"Report card changed concurrently. Refresh and retry."},{status:409});
 const {error:auditError}=await admin.from("audit_logs").insert({school_id:ctx.schoolId,user_id:ctx.user.id,action:`${action}_report_card`,entity_type:"report_card",entity_id:card.id,old_values:{status:card.status},new_values:patch,metadata:{student_id:card.student_id,academic_year_id:card.academic_year_id,term_id:card.term_id,class_id:card.class_id,overall_percentage:card.overall_percentage,overall_grade:card.overall_grade,subjects}});
 if(auditError){
   const restore=await admin.from("report_cards").update({status:card.status,approved_at:card.status==="approved"?card.approved_at:null,approved_by:card.status==="approved"?ctx.user.id:null,published_at:card.status==="published"?new Date().toISOString():null}).eq("id",card.id).eq("school_id",ctx.schoolId).eq("status",patch.status);
   return NextResponse.json({error:restore.error?"Report-card audit failed and status restoration requires reconciliation.":"Report-card status was restored because audit logging failed."},{status:500});
 }
 return NextResponse.json({ok:true});
}
