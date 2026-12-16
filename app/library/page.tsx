import Link from "next/link";
import Image from "next/image";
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

  const subjects: string[] = Array.from(new Set<string>((resources || []).map((r: any) => r.subject).filter((subject: unknown): subject is string => typeof subject === "string" && subject.trim().length > 0))).slice(0, 8);
  const content = <div className="space-y-7 pb-10">
    <section className="overflow-hidden rounded-2xl border border-[#e5e9e2] bg-[#f7f7f1]">
      <div className="grid items-stretch lg:grid-cols-[1.35fr_.65fr]">
        <div className="px-6 py-8 md:px-10 md:py-11">
          <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-[#71816f]">E-School Digital Library</p>
          <h1 className="mt-3 max-w-2xl font-serif text-4xl leading-[1.12] tracking-tight text-[#20372c] md:text-5xl">Knowledge is a journey.<br/><span className="text-[#71866e]">Find your next chapter.</span></h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-[#68756b]">A considered collection of textbooks, past papers, research and learning materials for every stage of study.</p>
          <form action="/library" className="mt-7 flex max-w-2xl flex-col gap-2 rounded-xl border border-[#e4e8df] bg-white p-2 shadow-sm sm:flex-row">
            <input name="q" defaultValue={params.q||""} placeholder="Search by title, subject or author" className="min-w-0 flex-1 rounded-lg px-4 py-3 text-sm text-[#263a2e] outline-none placeholder:text-[#9aa49a]"/>
            <button className="rounded-lg bg-[#244b38] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#315d45]">Search resources <span aria-hidden="true">→</span></button>
          </form>
        </div>
        <div className="hidden flex-col justify-between border-l border-[#e5e9e2] bg-[#eef0e8] p-8 lg:flex">
          <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#778574]">A place to learn</p>
          <div className="space-y-4">
            <div className="border-b border-[#d8ded3] pb-4"><p className="font-serif text-3xl text-[#294936]">Read.</p><p className="mt-1 text-xs text-[#758174]">Explore trusted learning material.</p></div>
            <div className="border-b border-[#d8ded3] pb-4"><p className="font-serif text-3xl text-[#294936]">Research.</p><p className="mt-1 text-xs text-[#758174]">Discover knowledge across subjects.</p></div>
            <div><p className="font-serif text-3xl text-[#294936]">Progress.</p><p className="mt-1 text-xs text-[#758174]">Keep your learning in one place.</p></div>
          </div>
          <p className="text-[10px] tracking-wide text-[#899386]">LEARNING • RESEARCH • DISCOVERY</p>
        </div>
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
            <div className="relative flex h-48 items-center justify-center overflow-hidden bg-[#f1f2ec]">
              {typeof r.cover_image_url === "string" && /^https:\/\//i.test(r.cover_image_url) ? (
                <Image src={r.cover_image_url} alt={`Cover of ${r.title}`} fill unoptimized sizes="(max-width: 768px) 100vw, 33vw" className="object-cover transition duration-500 group-hover:scale-[1.025]"/>
              ) : (
                <div className="relative flex h-full w-full flex-col justify-between overflow-hidden border-b border-[#e3e6dd] p-5">
                  <div className="flex items-center justify-between"><span className="text-[9px] font-semibold uppercase tracking-[.18em] text-[#7c8879]">E-School collection</span><span className="text-[10px] text-[#9aa294]">{String(r.resource_type||"resource").replace(/_/g," ")}</span></div>
                  <div className="max-w-[85%]"><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#7c8879]">{r.subject||"Learning resource"}</p><p className="mt-2 line-clamp-3 font-serif text-2xl leading-tight text-[#294735]">{r.title}</p></div>
                  <div className="flex items-end justify-between"><span className="text-[10px] text-[#899487]">{r.publisher||"Digital Library"}</span><span className="font-serif text-2xl text-[#a3ad9c]">E.</span></div>
                </div>
              )}
              <span className="absolute right-4 top-4 rounded-full border border-white/70 bg-white/90 px-3 py-1 text-[10px] font-semibold text-[#46624d] shadow-sm">{types[r.resource_type]||"Resource"}</span>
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
