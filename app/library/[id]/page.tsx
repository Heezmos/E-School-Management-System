import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import PremiumShell from "@/components/PremiumShell";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { toggleSavedLibraryResource, updateLibraryProgress } from "../actions";

type Params = Promise<{id:string}>;
type Search = Promise<{success?:string;error?:string}>;
const labels:Record<string,string>={textbook:"Textbook",journal_article:"Journal article",past_paper:"Past paper",thesis:"Thesis",report:"Report",lecture_notes:"Lecture notes",ebook:"E-book",course_material:"Course material",other:"Other"};
export default async function LibraryResourcePage({params,searchParams}:{params:Params;searchParams:Search}) {
  const {id}=await params;const messages=await searchParams;const ctx=await getPrimaryRole();if(!ctx.role)redirect("/no-role");
  const supabase=await createClient();const db=supabase as any;
  const {data:r,error}=await db.from("library_resources").select("*").eq("id",id).eq("status","published").maybeSingle();
  if(error||!r)notFound();
  const [{data:saved},{data:progress}]=await Promise.all([
    db.from("library_saved_resources").select("id").eq("user_id",ctx.user.id).eq("resource_id",id).maybeSingle(),
    db.from("library_resource_progress").select("progress_percent,last_opened_at").eq("user_id",ctx.user.id).eq("resource_id",id).maybeSingle()
  ]);
  const manager=ctx.role==="super_admin"||ctx.role==="school_admin";
  const roleLabel=ctx.role==="super_admin"?"Super Admin":ctx.role==="school_admin"?"School Admin":ctx.role==="teacher"?"Teacher":ctx.role==="student"?"Student":"Parent / Guardian";
  const body=<div className="space-y-5">
    <Link href="/library" className="inline-flex items-center gap-2 text-sm font-bold text-[#356b47]">← Back to Library</Link>
    {messages.success==="progress"?<p role="status" className="rounded-xl bg-[#f0f8f0] p-3 text-sm text-[#245d3b]">Your learning progress has been updated.</p>:null}
    <article className="rounded-2xl border border-[#e5ebe4] bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#edf4ed] px-3 py-1 text-xs font-bold text-[#397653]">{labels[r.resource_type]||"Resource"}</span><span className="text-xs text-[#879288]">{r.subject}</span></div>
      <h1 className="mt-4 text-3xl font-bold leading-tight text-[#20372a]">{r.title}</h1>
      <p className="mt-3 text-sm text-[#718075]">{r.authors?.length?r.authors.join(", "):"Author not listed"}{r.publication_year?" · "+r.publication_year:""}</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[["Publisher",r.publisher||"Not listed"],["Language",r.language||"English"],["Study level",r.level||"Not specified"],["Country focus",r.country_focus||"Not specified"],["Year",r.publication_year||"Not listed"],["Access",r.access_level]].map(([k,v])=><div key={k} className="rounded-xl bg-[#f7f8f3] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-[#879288]">{k}</p><p className="mt-1 text-sm font-semibold capitalize text-[#365342]">{v}</p></div>)}</div>
      {r.storage_path&&r.file_name?.toLowerCase().endsWith(".pdf")&&["open_access_verified","licensed","permission_granted"].includes(r.rights_status)&&["open","registered","institutional"].includes(r.access_level)&&(r.access_level!=="institutional"||(Boolean(r.school_id)&&(ctx.role==="super_admin"||ctx.schoolId===r.school_id)))?<section className="mt-8 overflow-hidden rounded-2xl border border-[#e1e8df] bg-[#f7f8f3]"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e1e8df] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8a987f]">Reading room</p><h2 className="mt-1 text-base font-bold text-[#294632]">Read this document</h2></div><a href={`/api/library/file?id=${r.id}`} className="rounded-lg bg-[#254c38] px-4 py-2 text-xs font-bold text-white">Download PDF</a></div><iframe title={`PDF reader: ${r.title}`} src={`/api/library/file?id=${r.id}&preview=1`} className="h-[720px] w-full bg-white" loading="lazy"/></section>:null}\n      <h2 className="mt-8 text-lg font-bold text-[#20372a]">About this resource</h2><p className="mt-2 whitespace-pre-line text-sm leading-7 text-[#718075]">{r.abstract||"No description provided."}</p>
      {r.tags?.length?<div className="mt-5 flex flex-wrap gap-2">{r.tags.map((tag:string)=><span key={tag} className="rounded-full border border-[#e3e8e0] px-3 py-1 text-xs text-[#718075]">{tag}</span>)}</div>:null}
      <div className="mt-7 flex flex-wrap gap-3 border-t border-[#edf0eb] pt-5">
        {r.storage_path&&["open_access_verified","licensed","permission_granted"].includes(r.rights_status)&&["open","registered","institutional"].includes(r.access_level)&&(r.access_level!=="institutional"||(Boolean(r.school_id)&&(ctx.role==="super_admin"||ctx.schoolId===r.school_id)))?<a href={`/api/library/file?id=${r.id}`} className="rounded-xl bg-[#174b3a] px-5 py-3 text-sm font-bold text-white">Open document ↗</a>:r.external_url&&(r.external_url.startsWith("https://")||r.external_url.startsWith("http://"))?<a href={r.external_url} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-[#174b3a] px-5 py-3 text-sm font-bold text-white">{r.access_level==="metadata_only"?"Visit official resource ↗":"Open source ↗"}</a>:<span className="rounded-xl bg-[#f7f8f3] px-4 py-3 text-xs text-[#718075]">The catalogue entry is available; document access is restricted or not attached.</span>}
        <form action={toggleSavedLibraryResource}><input type="hidden" name="resource_id" value={r.id}/><button className="rounded-xl border border-[#dfe7df] px-4 py-3 text-sm font-bold text-[#356b47]">{saved?"Remove from saved":"Save resource"}</button></form>
      </div>
    </article>
    <section className="rounded-2xl border border-[#e5ebe4] bg-white p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="font-bold text-[#20372a]">Your learning progress</h2><p className="mt-1 text-xs text-[#879288]">Track your progress through this resource.</p></div><strong className="text-lg text-[#356b47]">{Number(progress?.progress_percent||0)}%</strong></div><form action={updateLibraryProgress} className="mt-4 flex flex-wrap items-center gap-3"><input type="hidden" name="resource_id" value={r.id}/><input type="range" name="progress_percent" min="0" max="100" step="5" defaultValue={Number(progress?.progress_percent||0)} className="min-w-[180px] flex-1 accent-[#397653]"/><button className="rounded-xl bg-[#edf4ed] px-4 py-2.5 text-xs font-bold text-[#356b47]">Save progress</button></form></section>
  </div>;
  if(ctx.role==="school_admin")return <PremiumShell schoolName={ctx.schoolName||"School Workspace"} userLabel={ctx.user.email||"Administrator"} roleLabel="School Admin" nav={[{label:"Dashboard",href:"/school-admin",icon:"⌂",group:"OVERVIEW"},{label:"Library",href:"/library",icon:"▤",group:"LEARNING"}]}>{body}</PremiumShell>;
  const nav=ctx.role==="super_admin"?["Dashboard","Schools","Applications","Subscriptions","Platform Users","Analytics","Library","Support","Audit Logs","Settings"]:ctx.role==="teacher"?["Dashboard","My Classes","Assessments","Scores","Attendance","Student Feedback","Analytics","Announcements","Library"]:ctx.role==="student"?["Dashboard","My Subjects","Assessments","Results","Attendance","Feedback","Progress Analytics","Report Cards","Announcements","Library","Profile"]:["Home","My Children","Progress Analytics","Reports","Attendance","Feedback","Notifications","Announcements","Library","Profile"];
  return <DashboardShell schoolName={ctx.schoolName||"Platform Control Center"} roleLabel={roleLabel} title="Library Resource" subtitle="Learning and research resources" nav={nav}>{body}</DashboardShell>;
}
