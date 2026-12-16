import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import PremiumShell from "@/components/PremiumShell";
import { getPrimaryRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { toggleSavedLibraryResource } from "./actions";

const types: Record<string,string> = {
  textbook:"Textbooks", journal_article:"Research", past_paper:"Past papers", thesis:"Theses",
  report:"Reports", lecture_notes:"Lecture notes", ebook:"E-books", course_material:"Course materials", other:"Other"
};
const accents: Record<string,string> = {
  textbook:"from-[#d9e4d2] to-[#f0eadb]", journal_article:"from-[#dce5ec] to-[#f1eee7]",
  past_paper:"from-[#eee0cf] to-[#f5eee3]", thesis:"from-[#e2dced] to-[#f2edf5]",
  report:"from-[#d9e8e4] to-[#edf2ec]", lecture_notes:"from-[#e9e3d2] to-[#f4f0e5]",
  ebook:"from-[#d9e3d7] to-[#eef1e7]", course_material:"from-[#e3e8d8] to-[#f3f0e4]", other:"from-[#e5e5df] to-[#f4f2eb]"
};
const symbols: Record<string,string> = {textbook:"▤",journal_article:"⌕",past_paper:"▧",thesis:"✳",report:"▥",lecture_notes:"✎",ebook:"▣",course_material:"▤",other:"◈"};

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ q?:string; type?:string; subject?:string; saved?:string; sort?:string; page?:string; success?:string; error?:string }> }) {
  const params = await searchParams;
  const ctx = await getPrimaryRole();
  if (!ctx.role) redirect("/no-role");
  const supabase = await createClient();
  const db = supabase as any;
  const [{data:saved},{data:allSubjects}] = await Promise.all([
    db.from("library_saved_resources").select("resource_id").eq("user_id",ctx.user.id),
    db.from("library_resources").select("subject").eq("status","published").order("subject").limit(250)
  ]);
  const savedIds = new Set((saved||[]).map((x:any)=>x.resource_id));
  const pageSize = 24;
  const requestedPage = Number.parseInt(params.page || "1", 10);
  const pageNumber = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
  const cleanQ = (params.q||"").replace(/[^a-zA-Z0-9\s-]/g," ").trim().slice(0,100);
  let query = db.from("library_resources").select("*",{count:"exact"}).eq("status","published");
  if (params.sort === "title") query = query.order("title",{ascending:true});
  else if (params.sort === "oldest") query = query.order("created_at",{ascending:true});
  else query = query.order("updated_at",{ascending:false});
  query = query.range((pageNumber-1)*pageSize,pageNumber*pageSize-1);
  if (cleanQ) query = query.or(`title.ilike.%${cleanQ}%,subject.ilike.%${cleanQ}%,abstract.ilike.%${cleanQ}%,publisher.ilike.%${cleanQ}%`);
  if (params.type && types[params.type]) query = query.eq("resource_type",params.type);
  if (params.subject) query = query.ilike("subject",`%${params.subject.replace(/[%,_]/g," ").slice(0,80)}%`);
  if (params.saved === "1") query = savedIds.size ? query.in("id",[...savedIds]) : query.eq("id","00000000-0000-0000-0000-000000000000");
  const {data:resources,error,count} = await query;
  const manager = ctx.role==="super_admin" || ctx.role==="school_admin";
  const subjects = Array.from(new Set((allSubjects||[]).map((x:any)=>x.subject).filter((x:any)=>typeof x==="string"&&x.trim()))).slice(0,12) as string[];
  const total = count ?? resources?.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const paginationHref = (target:number) => { const p = new URLSearchParams(); if(params.q)p.set("q",params.q); if(params.type)p.set("type",params.type); if(params.subject)p.set("subject",params.subject); if(params.saved)p.set("saved",params.saved); if(params.sort)p.set("sort",params.sort); p.set("page",String(target)); return `/library?${p.toString()}`; };
  const nav = ctx.role==="school_admin"
    ? ["Dashboard","School Setup","User Management","Teachers","Students","Parents & Guardians","Classes","Subjects","Assessments","Attendance","Results & Reports","Analytics","Library","Help & Support"]
    : ctx.role==="teacher" ? ["Dashboard","My Classes","Assessments","Scores","Attendance","Student Feedback","Analytics","Announcements","Library"]
    : ctx.role==="student" ? ["Dashboard","My Subjects","Assessments","Results","Attendance","Feedback","Progress Analytics","Report Cards","Announcements","Library","Profile"]
    : ctx.role==="parent" ? ["Home","My Children","Progress Analytics","Reports","Attendance","Feedback","Notifications","Announcements","Library","Profile"]
    : ["Dashboard","Schools","Applications","Subscriptions","Platform Users","Analytics","Library","Support","Audit Logs","Settings"];

  const body = <div className="mx-auto max-w-[1500px] space-y-9 pb-12 text-[#26372d]">
    <section className="relative overflow-hidden rounded-[26px] border border-[#e4e8dc] bg-[#f1f2e9] px-7 py-8 sm:px-10 sm:py-10">
      <div className="pointer-events-none absolute -right-12 -top-20 h-72 w-72 rounded-full border-[1px] border-[#d6ddcf]"/><div className="pointer-events-none absolute -right-2 -top-10 h-52 w-52 rounded-full border-[1px] border-[#d6ddcf]"/>
      <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_300px]">
        <div><p className="text-[10px] font-bold uppercase tracking-[.24em] text-[#7b896f]">E-School · Academic resources</p>
          <h1 className="mt-3 max-w-2xl font-sans text-4xl font-semibold leading-[1.08] tracking-[-.035em] text-[#233d2e] sm:text-5xl">Knowledge lives here.</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#69796d]">Explore a growing collection of textbooks, research, past papers and learning materials selected for your academic journey.</p>
          <form action="/library" className="mt-6 flex max-w-[650px] items-center gap-2 rounded-xl border border-[#e0e5d9] bg-white p-1.5 shadow-[0_8px_28px_rgba(36,57,42,.06)]">
            <span className="pl-3 text-xl text-[#819080]">⌕</span><input name="q" defaultValue={params.q||""} placeholder="Search titles, subjects, authors or topics" className="min-w-0 flex-1 border-0 bg-transparent px-2 py-3 text-sm text-[#293d30] outline-none placeholder:text-[#a0aa9f]"/>
            <button className="rounded-lg bg-[#254c38] px-5 py-3 text-xs font-bold text-white hover:bg-[#1b3d2c]">Search</button>
          </form>
          <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-[#758575]"><span>Popular:</span>{["Mathematics","Science","English","ICT"].map(s=><Link key={s} href={`/library?subject=${encodeURIComponent(s)}`} className="underline decoration-[#c6d1c2] underline-offset-4 hover:text-[#254c38]">{s}</Link>)}</div>
        </div>
        <div className="hidden items-center justify-center lg:flex"><div className="relative h-[220px] w-[250px]">
          <div className="absolute left-5 top-8 h-[160px] w-[105px] -rotate-[13deg] rounded-[5px] bg-[#b9c8b1] p-3 shadow-xl"><div className="h-full border border-white/40 p-2"><div className="mt-6 text-[8px] uppercase tracking-[.2em] text-[#37533e]">E-School edition</div><div className="mt-2 font-serif text-xl leading-tight text-[#28432f]">The art of learning</div><div className="mt-5 h-1 w-8 bg-[#8a9d7f]"/></div></div>
          <div className="absolute left-[91px] top-1 h-[185px] w-[120px] rotate-[5deg] rounded-[5px] bg-[#d8cba9] p-3 shadow-2xl"><div className="h-full border border-white/50 p-2"><div className="mt-7 text-[8px] uppercase tracking-[.2em] text-[#786647]">Knowledge series</div><div className="mt-2 font-serif text-[22px] leading-tight text-[#54452f]">Ideas that shape tomorrow</div><div className="mt-6 h-1 w-8 bg-[#a58e64]"/></div></div>
          <div className="absolute left-[170px] top-9 h-[155px] w-[94px] rotate-[13deg] rounded-[5px] bg-[#6f8a78] p-2.5 shadow-xl"><div className="h-full border border-white/40 p-2"><div className="mt-7 text-[7px] uppercase tracking-[.18em] text-[#e8eee5]">Research</div><div className="mt-2 font-serif text-lg leading-tight text-white">New perspectives</div></div></div>
        </div></div>
      </div>
    </section>

    <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[[total,"Resources shown","Catalogue"],[savedIds.size,"Saved by you","Personal shelf"],[subjects.length,"Subjects","Explore"],[Object.keys(types).length,"Collections","Browse"]].map(([n,label,k])=><div key={String(label)} className="rounded-2xl border border-[#e7e9e1] bg-white px-4 py-4"><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#899487]">{k}</p><p className="mt-1 text-2xl font-semibold tracking-tight text-[#294632]">{n}</p><p className="mt-0.5 text-xs text-[#829084]">{label}</p></div>)}
    </section>

    <nav aria-label="Library navigation" className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e9e1] pb-4">
      <div className="flex flex-wrap gap-2"><Link href="/library" className={`rounded-full px-4 py-2 text-xs font-semibold ${!params.saved&&!params.type&&!params.subject?"bg-[#254c38] text-white":"border border-[#dfe5dc] bg-white text-[#586b5c]"}`}>Discover</Link><Link href="/library?saved=1" className={`rounded-full px-4 py-2 text-xs font-semibold ${params.saved==="1"?"bg-[#254c38] text-white":"border border-[#dfe5dc] bg-white text-[#586b5c]"}`}>My saved shelf ({savedIds.size})</Link></div>
      {manager?<Link href="/library/manage" className="rounded-full border border-[#d7e1d4] bg-[#edf2e9] px-4 py-2 text-xs font-bold text-[#34583d]">Manage library ↗</Link>:<span className="text-xs text-[#8a9588]">Your personal learning collection</span>}
    </nav>

    {params.success?<p role="status" className="rounded-xl border border-[#cce3d0] bg-[#f0f8f0] p-3 text-sm text-[#245d3b]">{params.success==="created"?"Resource draft created.":params.success==="rights_reviewed"?"Rights decision saved.":params.success==="file_uploaded"?"Private document uploaded.":"Library resource updated."}</p>:null}
    {params.error?<p role="alert" className="rounded-xl border border-[#f0d8d4] bg-[#fff5f3] p-3 text-sm text-[#91463d]">The requested library action could not be completed. Please review the item permissions and try again.</p>:null}

    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#9a8960]">Browse the collection</p><h2 className="mt-1 font-sans text-2xl font-semibold tracking-tight text-[#263d2e]">{params.saved==="1"?"Your saved shelf":params.q?"Search results":params.type?types[params.type]||"Resources":params.subject||"Explore resources"}</h2><p className="mt-1 text-sm text-[#7b887d]">Find the right material for your next lesson, assignment or research.</p></div><span className="text-xs text-[#879187]">{total} {total===1?"item":"items"}</span></div>
      <div className="flex flex-wrap gap-2"><Link href="/library" className={`rounded-full px-3.5 py-2 text-xs font-semibold ${!params.type?"bg-[#e9efe6] text-[#34583d]":"border border-[#e3e7df] bg-white text-[#6b796e]"}`}>All materials</Link>{Object.entries(types).map(([v,l])=><Link key={v} href={`/library?type=${v}`} className={`rounded-full px-3.5 py-2 text-xs font-semibold ${params.type===v?"bg-[#e9efe6] text-[#34583d]":"border border-[#e3e7df] bg-white text-[#6b796e]"}`}>{l}</Link>)}</div>
      {subjects.length>0?<div className="flex flex-wrap gap-2">{subjects.map(s=><Link key={s} href={`/library?subject=${encodeURIComponent(s)}`} className={`rounded-lg px-3 py-2 text-[11px] ${params.subject===s?"bg-[#e7eee5] text-[#34583d]":"bg-[#f3f4ef] text-[#718073] hover:bg-[#e9eee5]"}`}>{s}</Link>)}</div>:null}
      {error?<div className="rounded-2xl border border-[#eadfc8] bg-[#fffaf0] p-6 text-sm text-[#805d2c]"><p className="font-semibold">The catalogue database is not available.</p><p className="mt-1 leading-6">The Library interface is ready, but its database setup must be completed before resources can be displayed.</p></div>:null}
      <form action="/library" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6e9e1] bg-white px-4 py-3"><input type="hidden" name="q" value={params.q||""}/><input type="hidden" name="type" value={params.type||""}/><input type="hidden" name="subject" value={params.subject||""}/><input type="hidden" name="saved" value={params.saved||""}/><label className="text-xs font-semibold text-[#68786b]" htmlFor="library-sort">Sort catalogue</label><select id="library-sort" name="sort" defaultValue={params.sort||"newest"} className="rounded-lg border border-[#dfe5dc] bg-[#fbfcf8] px-3 py-2 text-xs text-[#425747]"><option value="newest">Recently added</option><option value="title">Title A–Z</option><option value="oldest">Oldest added</option></select><button className="rounded-lg bg-[#edf2e9] px-4 py-2 text-xs font-bold text-[#34583d]">Apply</button></form>
      <p className="text-[11px] text-[#849188]">Showing {total===0?0:(pageNumber-1)*pageSize+1}–{Math.min(pageNumber*pageSize,total)} of {total} catalogue resources</p><div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {(resources||[]).map((r:any)=><article key={r.id} className="group overflow-hidden rounded-2xl border border-[#e6e9e1] bg-white transition duration-200 hover:-translate-y-1 hover:border-[#cbd8c8] hover:shadow-[0_14px_32px_rgba(37,67,45,.08)]">
          <Link href={`/library/${r.id}`} className="block">
            <div className={`relative flex h-[210px] items-center justify-center overflow-hidden bg-gradient-to-br ${accents[r.resource_type]||accents.other}`}>
              {typeof r.cover_image_url==="string"&&/^https:\/\//i.test(r.cover_image_url)?<img src={r.cover_image_url} alt={`Cover of ${r.title}`} className="h-full max-w-full object-contain p-5 drop-shadow-xl transition duration-300 group-hover:scale-[1.03]"/>:<div className="relative flex h-[168px] w-[118px] flex-col justify-between rounded-[5px] border border-white/60 bg-[#fffdf4]/75 p-3 shadow-[0_14px_24px_rgba(49,62,43,.18)]"><span className="text-[7px] font-bold uppercase tracking-[.18em] text-[#7d896f]">E-School collection</span><div><div className="font-serif text-[17px] leading-[1.1] text-[#334b38]">{r.title}</div><div className="mt-2 h-[2px] w-7 bg-[#9aa88f]"/></div><span className="text-[8px] uppercase tracking-wider text-[#77846f]">{types[r.resource_type]||"Resource"}</span></div>}
              <span className="absolute bottom-3 left-3 rounded-full border border-white/60 bg-white/85 px-3 py-1 text-[9px] font-bold uppercase tracking-wide text-[#536b55]">{types[r.resource_type]||"Resource"}</span>
            </div>
            <div className="p-5"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#9a8960]">{r.subject||"General"}{r.publication_year?" · "+r.publication_year:""}</p><h3 className="mt-2 line-clamp-2 min-h-12 text-base font-semibold leading-6 text-[#293f30] group-hover:text-[#547a58]">{r.title}</h3><p className="mt-2 line-clamp-2 min-h-10 text-xs leading-5 text-[#829084]">{r.abstract||"Open this catalogue entry to view its details and access options."}</p><div className="mt-4 flex items-center justify-between border-t border-[#edf0e9] pt-3"><span className="text-[11px] text-[#879287]">{r.authors?.[0]||r.publisher||"E-School Library"}</span><span className="text-xs font-bold text-[#3e6848]">View details →</span></div></div>
          </Link>
          <div className="flex items-center justify-between border-t border-[#edf0e9] px-5 py-3"><span className="text-[10px] text-[#899489]">{r.language||"English"}</span><form action={toggleSavedLibraryResource}><input type="hidden" name="resource_id" value={r.id}/><button className="text-xs font-semibold text-[#477653]">{savedIds.has(r.id)?"♥ Saved":"♡ Save to shelf"}</button></form></div>
        </article>)}
        {!error&&!resources?.length?<div className="col-span-full rounded-2xl border border-dashed border-[#d8e1d5] bg-[#fbfcf8] px-6 py-16 text-center"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eaf0e6] text-2xl text-[#54785b]">▤</div><h3 className="mt-4 font-sans text-xl font-semibold tracking-tight text-[#294b35]">Nothing on this shelf yet</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#87948a]">{params.saved==="1"?"Save resources as you explore and they will be collected here.":"Approved books, research, past papers and course materials will appear here."}</p>{params.saved==="1"?<Link href="/library" className="mt-5 inline-flex rounded-full bg-[#254c38] px-5 py-2.5 text-xs font-bold text-white">Explore the catalogue</Link>:null}</div>:null}
      </div>
    </section>
      {pageCount>1?<nav aria-label="Library pagination" className="flex items-center justify-center gap-2 pt-4"><Link aria-disabled={pageNumber<=1} href={paginationHref(Math.max(1,pageNumber-1))} className={`rounded-lg border px-4 py-2 text-xs font-semibold ${pageNumber<=1?"pointer-events-none border-[#edf0e9] text-[#b2bbb0]":"border-[#dce5d9] bg-white text-[#45634a]"}`}>Previous</Link><span className="px-3 text-xs text-[#778578]">Page {pageNumber} of {pageCount}</span><Link aria-disabled={pageNumber>=pageCount} href={paginationHref(Math.min(pageCount,pageNumber+1))} className={`rounded-lg border px-4 py-2 text-xs font-semibold ${pageNumber>=pageCount?"pointer-events-none border-[#edf0e9] text-[#b2bbb0]":"border-[#dce5d9] bg-white text-[#45634a]"}`}>Next</Link></nav>:null}
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e6e9e1] pt-5 text-[11px] text-[#8a9588]"><span>E-School Digital Library · Learn without limits.</span><span>Access is governed by your school and resource permissions.</span></footer>
  </div>;

  if(ctx.role==="school_admin") return <PremiumShell schoolName={ctx.schoolName||"School Workspace"} userLabel={ctx.user.email||"Administrator"} roleLabel="School Admin" nav={[{label:"Dashboard",href:"/school-admin",icon:"⌂",group:"OVERVIEW"},{label:"School Setup",href:"/school-admin/setup",icon:"⚙",group:"OVERVIEW"},{label:"User Management",href:"/school-admin/users",icon:"♙",group:"PEOPLE"},{label:"Teachers",href:"/school-admin/teachers",icon:"♟",group:"PEOPLE"},{label:"Students",href:"/school-admin/students",icon:"♚",group:"PEOPLE"},{label:"Parents & Guardians",href:"/school-admin/parents",icon:"♧",group:"PEOPLE"},{label:"Classes",href:"/school-admin/classes",icon:"▦",group:"ACADEMICS"},{label:"Subjects",href:"/school-admin/subjects",icon:"▤",group:"ACADEMICS"},{label:"Assessments",href:"/school-admin/assessments",icon:"✓",group:"ACADEMICS"},{label:"Attendance",href:"/school-admin/attendance",icon:"◷",group:"ACADEMICS"},{label:"Results & Reports",href:"/school-admin/results",icon:"▥",group:"ACADEMICS"},{label:"Analytics",href:"/school-admin/analytics",icon:"⌁",group:"ACADEMICS"},{label:"Library",href:"/library",icon:"▤",group:"LEARNING"},{label:"Library management",href:"/library/manage",icon:"⚙",group:"LEARNING"},{label:"Help & Support",href:"/school-admin/support",icon:"?",group:"SUPPORT"}]}>{body}</PremiumShell>;
  const roleLabel=ctx.role==="super_admin"?"Super Admin":ctx.role==="teacher"?"Teacher":ctx.role==="student"?"Student":"Parent / Guardian";
  return <DashboardShell schoolName={ctx.schoolName||"Platform Control Center"} roleLabel={roleLabel} title="Digital Library" subtitle="Your academic collection, all in one place" nav={nav}>{body}</DashboardShell>;
}
