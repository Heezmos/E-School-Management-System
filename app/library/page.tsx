import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import PremiumShell from "@/components/PremiumShell";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createLibraryResource, reviewLibraryRights, updateLibraryStatus, uploadLibraryFile, toggleSavedLibraryResource } from "./actions";

const types: Record<string,string> = {
  textbook:"Textbook", journal_article:"Journal article", past_paper:"Past paper", thesis:"Thesis",
  report:"Report", lecture_notes:"Lecture notes", ebook:"E-book", course_material:"Course material", other:"Other"
};
const statuses: Record<string,string> = { draft:"Draft", in_review:"In review", published:"Published", archived:"Archived" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ q?:string; type?:string; subject?:string; saved?:string; success?:string; error?:string }> }) {
  const params = await searchParams;
  const ctx = await getPrimaryRole();
  if (!ctx.role) redirect("/no-role");
  const supabase = await createClient();
  const db = supabase as any;
  const { data: saved } = await db.from("library_saved_resources").select("resource_id").eq("user_id",ctx.user.id);
  const savedIds = new Set((saved||[]).map((x:any)=>x.resource_id));
  let query = db.from("library_resources").select("*").order("updated_at",{ascending:false}).limit(100);
  if (ctx.role !== "super_admin") query = query.or(`school_id.is.null,school_id.eq.${ctx.schoolId}`);
  if (params.q) query = query.or(`title.ilike.%${params.q.replace(/[,%()]/g," ")}%,subject.ilike.%${params.q.replace(/[,%()]/g," ")}%`);
  if (params.type) query = query.eq("resource_type",params.type);
  if (params.subject) query = query.ilike("subject",`%${params.subject.replace(/[%,_]/g," ")}%`);
  if (params.saved === "1") query = savedIds.size ? query.in("id", [...savedIds]) : query.eq("id","00000000-0000-0000-0000-000000000000");
  const { data: resources, error } = await query;
  const manager = ctx.role === "super_admin" || ctx.role === "school_admin";
  const nav = ctx.role === "school_admin"
    ? ["Dashboard","School Setup","User Management","Teachers","Students","Parents & Guardians","Classes","Subjects","Assessments","Attendance","Results & Reports","Analytics","Library","Help & Support"]
    : ctx.role === "teacher"
    ? ["Dashboard","My Classes","Assessments","Scores","Attendance","Student Feedback","Analytics","Announcements","Library"]
    : ctx.role === "student"
    ? ["Dashboard","My Subjects","Assessments","Results","Attendance","Feedback","Progress Analytics","Report Cards","Announcements","Library","Profile"]
    : ctx.role === "parent"
    ? ["Home","My Children","Progress Analytics","Reports","Attendance","Feedback","Notifications","Announcements","Library","Profile"]
    : ["Dashboard","Schools","Applications","Subscriptions","Platform Users","Analytics","Library","Support","Audit Logs","Settings"];

  const content = <div className="space-y-6">
    <section className="rounded-2xl border border-[#e4ebe5] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[.16em] text-[#66806d]">E-School learning resources</p><h1 className="mt-2 text-3xl font-bold text-[#183b2c]">Digital Library</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#6d7c70]">Discover textbooks, past papers, research, course materials and approved digital resources in one school library.</p></div>
        <div className="rounded-xl bg-[#edf4ed] px-4 py-3 text-sm font-semibold text-[#356b47]">{resources?.length ?? 0} resources</div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2"><Link href="/library" className="rounded-full bg-[#edf4ed] px-3 py-2 text-xs font-bold text-[#356b47]">All resources</Link><Link href="/library?saved=1" className="rounded-full border border-[#dfe7df] px-3 py-2 text-xs font-bold text-[#617568]">My saved resources</Link></div><form action="/library" className="mt-3 grid gap-3 sm:grid-cols-[1fr_180px_180px_auto]">
        <input name="q" defaultValue={params.q||""} placeholder="Search titles and subjects…" className="rounded-xl border border-[#dfe7df] px-4 py-3 text-sm outline-none focus:border-[#75a486]"/>
        <input name="subject" defaultValue={params.subject||""} placeholder="Subject" className="rounded-xl border border-[#dfe7df] px-3 py-3 text-sm"/><select name="type" defaultValue={params.type||""} className="rounded-xl border border-[#dfe7df] bg-white px-3 py-3 text-sm"><option value="">All resource types</option>{Object.entries(types).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
        <button className="rounded-xl bg-[#174b3a] px-5 py-3 text-sm font-bold text-white">Search library</button>
      </form>
    </section>
    {params.success ? <p role="status" className="rounded-xl border border-[#cce3d0] bg-[#f0f8f0] p-3 text-sm text-[#245d3b]">{params.success==="created"?"Resource draft created.":params.success==="rights_reviewed"?"Rights decision saved.":params.success==="file_uploaded"?"Private document uploaded.": "Library resource updated."}</p> : null}
    {params.error ? <p role="alert" className="rounded-xl border border-[#f0d8d4] bg-[#fff5f3] p-3 text-sm text-[#91463d]">{params.error==="rights_required"?"Complete a valid rights review before publishing.":params.error==="rights_evidence"?"Add a rights evidence reference first.":params.error==="rights_combination"?"The rights decision and access level do not match.":params.error==="file_type"?"Only PDF, EPUB, TXT and DOCX files are accepted.":params.error==="file_validation"?"Choose a non-empty file no larger than 50 MB.":"The requested library action could not be completed."}</p>:null}
    {error ? <p className="rounded-xl bg-[#fff5f3] p-4 text-sm text-[#91463d]">The library catalogue is not available yet. The E-School library migration must be applied before this module can load.</p> : null}
    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {(resources||[]).map((r:any)=><article key={r.id} className="rounded-2xl border border-[#e5ebe4] bg-white p-5 shadow-[0_3px_14px_rgba(27,55,36,.035)]">
        <div className="flex items-center justify-between gap-2"><span className="rounded-full bg-[#edf4ed] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#397653]">{types[r.resource_type]||"Resource"}</span><span className="text-[10px] text-[#879288]">{r.school_id?"School resource":"Platform resource"}</span></div>
        <h2 className="mt-4 text-lg font-bold leading-snug text-[#20372a]"><Link href={`/library/${r.id}`} className="hover:text-[#397653]">{r.title}</Link></h2><p className="mt-1 text-xs font-semibold text-[#66806d]">{r.subject}{r.publication_year?" · "+r.publication_year:""}</p>
        <p className="mt-3 line-clamp-3 text-sm leading-6 text-[#718075]">{r.abstract||"No description provided."}</p>
        <div className="mt-4 flex flex-wrap gap-2 text-[10px] text-[#879288]"><span>{r.language||"English"}</span>{r.level?<span>· {r.level}</span>:null}{r.publisher?<span>· {r.publisher}</span>:null}</div>
        <div className="mt-4 flex items-center justify-between border-t border-[#edf0eb] pt-3"><span className="text-[10px] font-semibold capitalize text-[#758477]">{manager?statuses[r.status]||r.status:"Available resource"}</span><form action={toggleSavedLibraryResource}><input type="hidden" name="resource_id" value={r.id}/><button className="text-xs font-bold text-[#397653]">{savedIds.has(r.id)?"Remove saved":"Save resource"}</button></form>
          {r.storage_path && r.status==="published" && ["open_access_verified","licensed","permission_granted"].includes(r.rights_status) && ["open","registered","institutional"].includes(r.access_level) ? <a href={`/api/library/file?id=${r.id}`} className="text-xs font-bold text-[#397653]">Open document ↗</a> : r.external_url && r.status==="published" && r.access_level==="open" ? <a href={r.external_url} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#397653]">Open source ↗</a> : <span className="text-[10px] text-[#98a198]">{r.storage_path?"Access restricted":"Catalogue record"}</span>}
        </div>
        {manager ? <div className="mt-4 space-y-3 border-t border-[#edf0eb] pt-3">
          <details><summary className="cursor-pointer text-xs font-bold text-[#397653]">Rights & access review</summary><form action={reviewLibraryRights} className="mt-3 space-y-2">
            <input type="hidden" name="resource_id" value={r.id}/>
            <select name="rights_status" defaultValue={r.rights_status} className="w-full rounded-lg border border-[#dfe7dd] p-2 text-xs"><option value="pending_review">Pending review</option><option value="open_access_verified">Open access verified</option><option value="licensed">Licensed</option><option value="permission_granted">Permission granted</option><option value="metadata_only">Metadata only</option><option value="restricted">Restricted</option></select>
            <select name="access_level" defaultValue={r.access_level} className="w-full rounded-lg border border-[#dfe7dd] p-2 text-xs"><option value="metadata_only">Metadata only</option><option value="open">Open</option><option value="registered">Registered users</option><option value="institutional">Institutional</option></select>
            <input name="rights_evidence" defaultValue={r.rights_evidence||""} placeholder="Licence URL or permission evidence" maxLength={2000} className="w-full rounded-lg border border-[#dfe7dd] p-2 text-xs"/>
            <label className="flex items-center gap-2 text-xs text-[#617568]"><input type="checkbox" name="is_open_access" defaultChecked={r.is_open_access}/> Verified open access</label>
            <button className="rounded-lg bg-[#eaf2e9] px-3 py-2 text-xs font-bold text-[#356b47]">Save rights decision</button>
          </form></details>
          <details><summary className="cursor-pointer text-xs font-bold text-[#397653]">Attach document</summary><form action={uploadLibraryFile} className="mt-3 space-y-2"><input type="hidden" name="resource_id" value={r.id}/><p className="text-[11px] text-[#718075]">{r.file_name||"No file attached"}</p><input name="file" type="file" accept=".pdf,.epub,.txt,.docx" required className="w-full text-xs"/><button className="rounded-lg bg-[#eaf2e9] px-3 py-2 text-xs font-bold text-[#356b47]">Upload private file</button></form></details>
          <div className="flex flex-wrap gap-2">{r.status==="draft"? <StatusForm id={r.id} status="in_review" label="Send to review"/>:null}{["in_review","published"].includes(r.status)?<StatusForm id={r.id} status={r.status==="published"?"archived":"published"} label={r.status==="published"?"Archive":"Publish"}/>:null}{r.status==="archived"?<StatusForm id={r.id} status="draft" label="Restore"/>:null}</div>
        </div>:null}
      </article>)}
      {!error && !resources?.length ? <div className="col-span-full rounded-2xl border border-dashed border-[#dbe5dc] bg-white p-12 text-center"><h2 className="font-bold text-[#365342]">Your library is ready to grow</h2><p className="mt-2 text-sm text-[#7b897e]">Approved books, research materials and learning resources will appear here.</p></div>:null}
    </section>
    {manager ? <section className="rounded-2xl border border-[#e5ebe4] bg-white p-6"><h2 className="text-lg font-bold text-[#20372a]">Add library resource</h2><p className="mt-1 text-xs text-[#879288]">New entries are saved as drafts with access restricted until rights review.</p><form action={createLibraryResource} className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <input name="title" required maxLength={300} placeholder="Resource title *" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/>
      <input name="subject" required maxLength={120} placeholder="Subject *" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/>
      <select name="resource_type" className="rounded-xl border border-[#dfe7df] bg-white p-3 text-sm">{Object.entries(types).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
      <input name="authors" placeholder="Authors (comma separated)" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/>
      <input name="external_url" type="url" placeholder="External source URL (optional)" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="publisher" placeholder="Publisher" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/>
      <input name="publication_year" type="number" min="1400" max="2200" placeholder="Publication year" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/>
      <input name="language" defaultValue="English" placeholder="Language" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/>
      <input name="country_focus" placeholder="Country focus e.g. Sierra Leone" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/>
      <input name="level" placeholder="Study level" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/>
      <input name="tags" placeholder="Tags, comma separated" className="rounded-xl border border-[#dfe7df] p-3 text-sm md:col-span-2"/>
      <textarea name="abstract" maxLength={10000} placeholder="Description" className="min-h-24 rounded-xl border border-[#dfe7df] p-3 text-sm md:col-span-2"/>
      {ctx.role==="super_admin"?<p className="rounded-xl bg-[#f6f8f3] p-3 text-xs text-[#718075]">This resource will be available platform-wide.</p>:null}
      <div className="flex items-center justify-end"><button className="rounded-xl bg-[#174b3a] px-5 py-3 text-sm font-bold text-white">Save resource draft</button></div>
    </form></section>:null}
  </div>;

  if (ctx.role === "school_admin") return <PremiumShell schoolName={ctx.schoolName||"School Workspace"} userLabel={ctx.user.email||"Administrator"} roleLabel="School Admin" nav={[{label:"Dashboard",href:"/school-admin",icon:"⌂",group:"OVERVIEW"},{label:"School Setup",href:"/school-admin/setup",icon:"⚙",group:"OVERVIEW"},{label:"User Management",href:"/school-admin/users",icon:"♙",group:"PEOPLE"},{label:"Teachers",href:"/school-admin/teachers",icon:"♟",group:"PEOPLE"},{label:"Students",href:"/school-admin/students",icon:"♚",group:"PEOPLE"},{label:"Parents & Guardians",href:"/school-admin/parents",icon:"♧",group:"PEOPLE"},{label:"Classes",href:"/school-admin/classes",icon:"▦",group:"ACADEMICS"},{label:"Subjects",href:"/school-admin/subjects",icon:"▤",group:"ACADEMICS"},{label:"Assessments",href:"/school-admin/assessments",icon:"✓",group:"ACADEMICS"},{label:"Attendance",href:"/school-admin/attendance",icon:"◷",group:"ACADEMICS"},{label:"Results & Reports",href:"/school-admin/results",icon:"▥",group:"ACADEMICS"},{label:"Analytics",href:"/school-admin/analytics",icon:"⌁",group:"ACADEMICS"},{label:"Library",href:"/library",icon:"▤",group:"LEARNING"},{label:"Help & Support",href:"/school-admin/support",icon:"?",group:"SUPPORT"}]}>{content}</PremiumShell>;
  const roleLabel = ctx.role==="super_admin"?"Super Admin":ctx.role==="teacher"?"Teacher":ctx.role==="student"?"Student":"Parent / Guardian";
  return <DashboardShell schoolName={ctx.schoolName||"Platform Control Center"} roleLabel={roleLabel} title="Digital Library" subtitle="Learning and research resources within E-School" nav={nav}>{content}</DashboardShell>;
}

function StatusForm({id,status,label}:{id:string;status:string;label:string}) {
  return <form action={updateLibraryStatus}><input type="hidden" name="resource_id" value={id}/><input type="hidden" name="status" value={status}/><button className="rounded-lg border border-[#dce8dc] px-3 py-2 text-[11px] font-bold text-[#356b47]">{label}</button></form>;
}
