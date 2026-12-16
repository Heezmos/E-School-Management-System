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
  if (params.q) query = query.or(`title.ilike.%${params.q.replace(/[^a-zA-Z0-9\s-]/g," ")}%,subject.ilike.%${params.q.replace(/[,%()]/g," ")}%`);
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

  const subjects = [...new Set((resources||[]).map((r:any)=>r.subject).filter(Boolean))].slice(0,8);
  const content = <div className="space-y-7 pb-10">
    <section className="relative overflow-hidden rounded-[28px] bg-[#102d27] px-7 py-9 text-white shadow-[0_18px_50px_rgba(15,45,37,.16)] md:px-10 md:py-12">
      <div className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full border border-white/10"/><div className="pointer-events-none absolute -right-5 -top-10 h-64 w-64 rounded-full border border-white/10"/>
      <div className="relative z-10 max-w-3xl">
        <p className="text-[11px] font-bold uppercase tracking-[.24em] text-[#b7d5bb]">E-School · Knowledge centre</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-5xl">A world of knowledge,<br/><span className="font-serif italic text-[#c9dfc1]">all in one place.</span></h1>
        <p className="mt-4 max-w-xl text-sm leading-7 text-[#d2e0d8] md:text-base">Explore textbooks, past examination papers, research and learning materials curated for your academic journey.</p>
        <form action="/library" className="mt-7 flex max-w-2xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-xl sm:flex-row">
          <input name="q" defaultValue={params.q||""} placeholder="What would you like to learn today?" className="min-w-0 flex-1 rounded-xl px-4 py-3 text-sm text-[#20372a] outline-none placeholder:text-[#9aa79e]"/>
          <button className="rounded-xl bg-[#b9d4b5] px-6 py-3 text-sm font-bold text-[#173a2d] transition hover:bg-[#cde3c7]">Search library <span aria-hidden="true">→</span></button>
        </form>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#c7d9cf]"><span>✦ Curated learning resources</span><span>◈ School learning collection</span><span>⌑ Save resources for later</span></div>
      </div>
      <div className="absolute bottom-0 right-8 hidden h-[88%] w-64 items-end justify-center gap-2 opacity-90 lg:flex" aria-hidden="true">
        <div className="mb-8 h-48 w-12 -rotate-12 rounded-l-md border-l-4 border-[#d2b98a] bg-gradient-to-r from-[#345b4b] to-[#527b62] shadow-2xl"><div className="mt-8 border-y border-white/30 py-2 text-center font-serif text-[9px] tracking-widest text-white">READ</div></div>
        <div className="mb-2 h-60 w-16 rotate-3 rounded-sm border-l-4 border-[#c5a56f] bg-gradient-to-r from-[#b18a55] to-[#d1b27b] shadow-2xl"><div className="mt-12 border-y border-white/40 py-3 text-center font-serif text-[10px] text-[#3e3324]">LEARN</div></div>
        <div className="mb-5 h-52 w-14 rotate-12 rounded-r-md border-r-4 border-[#d9d0b6] bg-gradient-to-r from-[#738b83] to-[#9db4a4] shadow-2xl"><div className="mt-10 border-y border-white/40 py-2 text-center font-serif text-[9px] text-[#183b2c]">GROW</div></div>
      </div>
    </section>

    <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div className="rounded-2xl border border-[#e6ece5] bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-[#829087]">In the library</p><p className="mt-2 text-2xl font-semibold text-[#193c2e]">{resources?.length??0}</p><p className="mt-1 text-xs text-[#839087]">Available catalogue items</p></div>
      <div className="rounded-2xl border border-[#e6ece5] bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-[#829087]">Subjects</p><p className="mt-2 text-2xl font-semibold text-[#193c2e]">{subjects.length}</p><p className="mt-1 text-xs text-[#839087]">Learning areas represented</p></div>
      <div className="rounded-2xl border border-[#e6ece5] bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-[#829087]">Your collection</p><p className="mt-2 text-2xl font-semibold text-[#193c2e]">{savedIds.size}</p><p className="mt-1 text-xs text-[#839087]">Resources saved by you</p></div>
      <div className="rounded-2xl border border-[#e6ece5] bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-wider text-[#829087]">Your access</p><p className="mt-2 text-lg font-semibold text-[#193c2e]">E-School</p><p className="mt-1 text-xs text-[#839087]">One secure learning account</p></div>
    </section>

    {params.success ? <p role="status" className="rounded-xl border border-[#cce3d0] bg-[#f0f8f0] p-3 text-sm text-[#245d3b]">{params.success==="created"?"Resource draft created.":params.success==="rights_reviewed"?"Rights decision saved.":params.success==="file_uploaded"?"Private document uploaded.":"Library resource updated."}</p> : null}
    {params.error ? <p role="alert" className="rounded-xl border border-[#f0d8d4] bg-[#fff5f3] p-3 text-sm text-[#91463d]">{params.error==="rights_required"?"Complete a valid rights review before publishing.":params.error==="rights_evidence"?"Add a rights evidence reference first.":params.error==="rights_combination"?"The rights decision and access level do not match.":params.error==="file_type"?"Only PDF, EPUB, TXT and DOCX files are accepted.":params.error==="file_validation"?"Choose a non-empty file no larger than 50 MB.":"The requested library action could not be completed."}</p>:null}

    <section>
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[.18em] text-[#78907e]">Browse and discover</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#193c2e]">Explore the collection</h2></div><Link href="/library?saved=1" className="rounded-full border border-[#dce6dc] bg-white px-4 py-2 text-xs font-bold text-[#315c43] hover:bg-[#f2f7f1]">♡ My saved resources ({savedIds.size})</Link></div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/library" className={`rounded-full px-4 py-2 text-xs font-semibold ${!params.type&&!params.subject?"bg-[#193f30] text-white":"border border-[#dce6dc] bg-white text-[#587061]"}`}>All resources</Link>
        {Object.entries(types).slice(0,7).map(([v,l])=><Link key={v} href={`/library?type=${v}`} className={`rounded-full px-4 py-2 text-xs font-semibold ${params.type===v?"bg-[#193f30] text-white":"border border-[#dce6dc] bg-white text-[#587061]"}`}>{l}</Link>)}
      </div>
      {subjects.length>0?<div className="mt-3 flex flex-wrap gap-2">{subjects.map((s:string)=><Link key={s} href={`/library?subject=${encodeURIComponent(s)}`} className="text-xs text-[#718477] underline decoration-[#c6d5c8] underline-offset-4">{s}</Link>)}</div>:null}
    </section>

    {error ? <div className="rounded-2xl border border-[#eadfc8] bg-[#fffaf0] p-6 text-sm text-[#805d2c]"><p className="font-semibold">The library catalogue is waiting for its database setup.</p><p className="mt-1 leading-6">The new Library experience is in place, but its database migration still needs to be safely applied before resources can appear.</p></div>:null}

    <section>
      <div className="mb-4 flex items-end justify-between"><div><h2 className="text-xl font-semibold text-[#193c2e]">{params.saved==="1"?"Your saved resources":params.q?"Search results":"Resources for your learning"}</h2><p className="mt-1 text-xs text-[#849188]">{resources?.length??0} {resources?.length===1?"resource":"resources"} found</p></div><span className="text-xs text-[#849188]">Recently added first</span></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {(resources||[]).map((r:any,i:number)=><article key={r.id} className="group overflow-hidden rounded-2xl border border-[#e4ebe3] bg-white transition duration-200 hover:-translate-y-1 hover:border-[#c5d8c6] hover:shadow-[0_14px_35px_rgba(31,65,45,.09)]">
          <Link href={`/library/${r.id}`} className="block">
            <div className={`relative flex h-44 items-end overflow-hidden p-5 ${["bg-[#e8eee4]","bg-[#e9e9df]","bg-[#e7eceb]","bg-[#f0e8dc]"][i%4]}`}>
              <div className="absolute -right-8 -top-10 h-40 w-40 rounded-full border border-[#59765e]/15"/><div className="absolute -right-2 top-2 h-28 w-28 rounded-full border border-[#59765e]/15"/>
              <div className={`relative flex h-32 w-[92px] flex-col justify-between rounded-r-md border-l-[5px] p-3 shadow-[5px_8px_14px_rgba(25,45,31,.2)] ${["border-[#b99b6a] bg-gradient-to-br from-[#355b48] to-[#173a2d] text-white","border-[#c4a36f] bg-gradient-to-br from-[#a47d4d] to-[#6f5034] text-white","border-[#c4d1c2] bg-gradient-to-br from-[#7d9990] to-[#405f55] text-white","border-[#c9b9a1] bg-gradient-to-br from-[#e1d2b8] to-[#b6a083] text-[#4c4336]"][i%4]}`}>
                <span className="text-[8px] font-bold uppercase tracking-[.2em]">E-School</span><span className="line-clamp-3 font-serif text-[11px] font-semibold leading-tight">{r.title}</span><span className="text-[8px] uppercase tracking-widest">{types[r.resource_type]||"Resource"}</span>
              </div>
              <span className="absolute right-4 top-4 rounded-full bg-white/80 px-3 py-1 text-[10px] font-semibold text-[#46624d] backdrop-blur">{types[r.resource_type]||"Resource"}</span>
            </div>
            <div className="p-5"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#7e9582]">{r.subject||"General learning"} {r.publication_year?"· "+r.publication_year:""}</p><h3 className="mt-2 line-clamp-2 min-h-12 text-base font-semibold leading-6 text-[#203c2d] group-hover:text-[#54805d]">{r.title}</h3><p className="mt-2 line-clamp-2 min-h-10 text-xs leading-5 text-[#849087]">{r.abstract||"Explore this resource and its learning details."}</p><div className="mt-4 flex items-center justify-between border-t border-[#edf1eb] pt-3"><span className="text-[11px] text-[#849087]">{r.publisher||r.language||"E-School collection"}</span><span className="text-xs font-bold text-[#376749]">View resource →</span></div></div>
          </Link>
          <div className="flex items-center justify-between border-t border-[#edf1eb] px-5 py-3"><span className="text-[10px] font-semibold text-[#849087]">{manager?statuses[r.status]||r.status:"Learning resource"}</span><form action={toggleSavedLibraryResource}><input type="hidden" name="resource_id" value={r.id}/><button className="text-xs font-semibold text-[#477653]">{savedIds.has(r.id)?"♥ Saved":"♡ Save for later"}</button></form></div>
          {manager ? <div className="border-t border-[#edf1eb] px-5 py-3"><details><summary className="cursor-pointer text-xs font-semibold text-[#52745b]">Manage this resource</summary><div className="mt-3 space-y-3"><details><summary className="cursor-pointer text-xs font-semibold">Rights & access review</summary><form action={reviewLibraryRights} className="mt-3 space-y-2"><input type="hidden" name="resource_id" value={r.id}/><select name="rights_status" defaultValue={r.rights_status} className="w-full rounded-lg border border-[#dfe7dd] p-2 text-xs"><option value="pending_review">Pending review</option><option value="open_access_verified">Open access verified</option><option value="licensed">Licensed</option><option value="permission_granted">Permission granted</option><option value="metadata_only">Metadata only</option><option value="restricted">Restricted</option></select><select name="access_level" defaultValue={r.access_level} className="w-full rounded-lg border border-[#dfe7dd] p-2 text-xs"><option value="metadata_only">Metadata only</option><option value="open">Open</option><option value="registered">Registered users</option><option value="institutional">Institutional</option></select><input name="rights_evidence" defaultValue={r.rights_evidence||""} placeholder="Licence URL or permission evidence" maxLength={2000} className="w-full rounded-lg border border-[#dfe7dd] p-2 text-xs"/><label className="flex items-center gap-2 text-xs text-[#617568]"><input type="checkbox" name="is_open_access" defaultChecked={r.is_open_access}/> Verified open access</label><button className="rounded-lg bg-[#eaf2e9] px-3 py-2 text-xs font-bold text-[#356b47]">Save rights decision</button></form></details><details><summary className="cursor-pointer text-xs font-semibold">Attach document</summary><form action={uploadLibraryFile} className="mt-3 space-y-2"><input type="hidden" name="resource_id" value={r.id}/><p className="text-[11px] text-[#718075]">{r.file_name||"No file attached"}</p><input name="file" type="file" accept=".pdf,.epub,.txt,.docx" required className="w-full text-xs"/><button className="rounded-lg bg-[#eaf2e9] px-3 py-2 text-xs font-bold text-[#356b47]">Upload private file</button></form></details><div className="flex flex-wrap gap-2">{r.status==="draft"?<StatusForm id={r.id} status="in_review" label="Send to review"/>:null}{["in_review","published"].includes(r.status)?<StatusForm id={r.id} status={r.status==="published"?"archived":"published"} label={r.status==="published"?"Archive":"Publish"}/>:null}{r.status==="archived"?<StatusForm id={r.id} status="draft" label="Restore"/>:null}</div></div></details></div>:null}
        </article>)}
        {!error&&!resources?.length?<div className="col-span-full rounded-2xl border border-dashed border-[#d8e4d8] bg-white px-6 py-16 text-center"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#edf4eb] text-2xl text-[#54785b]">⌑</div><h3 className="mt-4 text-lg font-semibold text-[#294b35]">Your next discovery starts here</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#87948a]">Books, examination papers, research and course materials will appear in this collection as they are approved and added.</p>{params.saved==="1"?<Link href="/library" className="mt-5 inline-flex rounded-full bg-[#1c4935] px-5 py-2.5 text-xs font-bold text-white">Explore all resources</Link>:null}</div>:null}
      </div>
    </section>

    {manager?<section className="overflow-hidden rounded-2xl border border-[#dfe9df] bg-white"><details><summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 bg-[#f5f8f3] px-6 py-5"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#78907e]">Library administration</p><h2 className="mt-1 text-lg font-semibold text-[#244532]">Add a new resource</h2><p className="mt-1 text-xs text-[#819086]">Create a catalogue entry. New items remain private drafts until reviewed.</p></div><span className="rounded-full bg-[#1d4936] px-4 py-2 text-xs font-bold text-white">＋ Add resource</span></summary><form action={createLibraryResource} className="grid gap-3 p-6 md:grid-cols-2 xl:grid-cols-3">
      <input name="title" required maxLength={300} placeholder="Resource title *" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="subject" required maxLength={120} placeholder="Subject *" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><select name="resource_type" className="rounded-xl border border-[#dfe7df] bg-white p-3 text-sm">{Object.entries(types).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><input name="authors" placeholder="Authors (comma separated)" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="external_url" type="url" placeholder="External source URL (optional)" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="publisher" placeholder="Publisher" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="publication_year" type="number" min="1400" max="2200" placeholder="Publication year" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="language" defaultValue="English" placeholder="Language" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="country_focus" placeholder="Country focus e.g. Sierra Leone" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="level" placeholder="Study level" className="rounded-xl border border-[#dfe7df] p-3 text-sm"/><input name="tags" placeholder="Tags, comma separated" className="rounded-xl border border-[#dfe7df] p-3 text-sm md:col-span-2"/><textarea name="abstract" maxLength={10000} placeholder="Description" className="min-h-24 rounded-xl border border-[#dfe7df] p-3 text-sm md:col-span-2"/><div className="flex items-center justify-between gap-3 md:col-span-2 xl:col-span-3"><p className="text-xs text-[#839087]">New resources start as drafts with restricted access.</p><button className="rounded-xl bg-[#1d4936] px-6 py-3 text-sm font-bold text-white">Save resource draft</button></div>
    </form></details></section>:null}
  </div>;

  if (ctx.role === "school_admin") return <PremiumShell schoolName={ctx.schoolName||"School Workspace"} userLabel={ctx.user.email||"Administrator"} roleLabel="School Admin" nav={[{label:"Dashboard",href:"/school-admin",icon:"⌂",group:"OVERVIEW"},{label:"School Setup",href:"/school-admin/setup",icon:"⚙",group:"OVERVIEW"},{label:"User Management",href:"/school-admin/users",icon:"♙",group:"PEOPLE"},{label:"Teachers",href:"/school-admin/teachers",icon:"♟",group:"PEOPLE"},{label:"Students",href:"/school-admin/students",icon:"♚",group:"PEOPLE"},{label:"Parents & Guardians",href:"/school-admin/parents",icon:"♧",group:"PEOPLE"},{label:"Classes",href:"/school-admin/classes",icon:"▦",group:"ACADEMICS"},{label:"Subjects",href:"/school-admin/subjects",icon:"▤",group:"ACADEMICS"},{label:"Assessments",href:"/school-admin/assessments",icon:"✓",group:"ACADEMICS"},{label:"Attendance",href:"/school-admin/attendance",icon:"◷",group:"ACADEMICS"},{label:"Results & Reports",href:"/school-admin/results",icon:"▥",group:"ACADEMICS"},{label:"Analytics",href:"/school-admin/analytics",icon:"⌁",group:"ACADEMICS"},{label:"Library",href:"/library",icon:"▤",group:"LEARNING"},{label:"Help & Support",href:"/school-admin/support",icon:"?",group:"SUPPORT"}]}>{content}</PremiumShell>;
  const roleLabel = ctx.role==="super_admin"?"Super Admin":ctx.role==="teacher"?"Teacher":ctx.role==="student"?"Student":"Parent / Guardian";
  return <DashboardShell schoolName={ctx.schoolName||"Platform Control Center"} roleLabel={roleLabel} title="Digital Library" subtitle="Learning and research resources within E-School" nav={nav}>{content}</DashboardShell>;
}

function StatusForm({id,status,label}:{id:string;status:string;label:string}) {
  return <form action={updateLibraryStatus}><input type="hidden" name="resource_id" value={id}/><input type="hidden" name="status" value={status}/><button className="rounded-lg border border-[#dce8dc] px-3 py-2 text-[11px] font-bold text-[#356b47]">{label}</button></form>;
}
