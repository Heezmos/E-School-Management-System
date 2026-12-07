import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-eschool-dispatch-secret","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
function constantTimeMatch(supplied:string,expected:string){const a=new TextEncoder().encode(supplied),b=new TextEncoder().encode(expected);let mismatch=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)mismatch|=(a[i]??0)^(b[i]??0);return mismatch===0;}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const dispatchSecret=Deno.env.get("ESCHOOL_DVL_DISPATCH_SECRET");
 const sourceToken=Deno.env.get("DVL_ESCHOOL_SOURCE_TOKEN");
 const ingestUrl=Deno.env.get("DVL_EVENT_INGEST_URL");
 const supabaseUrl=Deno.env.get("SUPABASE_URL");
 const serviceRoleKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!dispatchSecret||!sourceToken||!ingestUrl||!supabaseUrl||!serviceRoleKey)return reply({error:"Dispatcher secrets are not fully configured"},503);
 if(!constantTimeMatch(req.headers.get("x-eschool-dispatch-secret")??"",dispatchSecret))return reply({error:"Unauthorized"},401);
 const admin=createClient(supabaseUrl,serviceRoleKey,{db:{schema:"eschool"},auth:{persistSession:false,autoRefreshToken:false}});
 const{data:rows,error}=await admin.rpc("eschool_claim_dvl_events",{p_limit:20});
 if(error)return reply({error:"Could not claim E-School event batch"},500);
 if(!rows?.length)return reply({delivered:0,failed:0,held:0});
 let delivered=0,failed=0,held=0;
 for(const row of rows){
  let upstream:Response;
  try{
   upstream=await fetch(ingestUrl,{method:"POST",headers:{"Content-Type":"application/json","x-dvl-source-token":sourceToken},body:JSON.stringify({event_id:row.event_id,event_type:row.event_type,schema_version:1,occurred_at:row.occurred_at,currency:row.currency??undefined,payload:row.payload}),signal:AbortSignal.timeout(10000)});
  }catch{
   await admin.from("eschool_dvl_event_outbox").update({delivery_status:"failed",last_error:"Management Hub endpoint unreachable"}).eq("id",row.id);failed++;continue;
  }
  if(upstream.status===202||upstream.status===200){
   const result=await upstream.json().catch(()=>({}));
   if(result.accepted===true){
    await admin.from("eschool_dvl_event_outbox").update({delivery_status:"delivered",delivered_at:new Date().toISOString(),last_error:null}).eq("id",row.id);delivered++;continue;
   }
  }
  const authFailure=upstream.status===401||upstream.status===403;
  const reason=authFailure?"Management Hub rejected source credentials or event type":upstream.status===429?"Management Hub rate limited delivery":`Management Hub returned HTTP ${upstream.status}`;
  await admin.from("eschool_dvl_event_outbox").update({delivery_status:authFailure?"held":"failed",last_error:reason}).eq("id",row.id);
  if(authFailure)held++;else failed++;
 }
 return reply({delivered,failed,held,processed:rows.length});
});