-- Native E-School Library module.
-- This migration belongs to the E-School database/schema only. It does not
-- import EduBridge's standalone public-schema tables or user accounts.

create table if not exists eschool.library_resources (
  id uuid primary key default gen_random_uuid(),
  school_id uuid null references eschool.schools(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 300),
  subject text not null check (char_length(subject) between 2 and 120),
  abstract text not null default '' check (char_length(abstract) <= 10000),
  resource_type text not null default 'other' check (resource_type in ('textbook','journal_article','past_paper','thesis','report','lecture_notes','ebook','course_material','other')),
  authors text[] not null default '{}',
  publication_year integer null check (publication_year is null or publication_year between 1400 and 2200),
  level text null,
  publisher text null,
  language text not null default 'English',
  country_focus text null,
  tags text[] not null default '{}',
  rights_status text not null default 'pending_review' check (rights_status in ('pending_review','open_access_verified','licensed','permission_granted','metadata_only','restricted')),
  access_level text not null default 'metadata_only' check (access_level in ('metadata_only','open','registered','institutional')),
  rights_evidence text null,
  rights_reviewed_at timestamptz null,
  rights_reviewed_by uuid null references auth.users(id),
  is_open_access boolean not null default false,
  status text not null default 'draft' check (status in ('draft','in_review','published','archived')),
  storage_path text null,
  file_name text null,
  external_url text null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint library_resources_rights_evidence_check check (
    rights_status not in ('open_access_verified','licensed','permission_granted')
    or (rights_evidence is not null and char_length(trim(rights_evidence)) > 0 and rights_reviewed_at is not null)
  )
);

create index if not exists library_resources_school_status_idx
  on eschool.library_resources (school_id, status, updated_at desc);
create index if not exists library_resources_subject_idx
  on eschool.library_resources (subject);
create index if not exists library_resources_type_idx
  on eschool.library_resources (resource_type);

create table if not exists eschool.library_saved_resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resource_id uuid not null references eschool.library_resources(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, resource_id)
);

create table if not exists eschool.library_resource_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resource_id uuid not null references eschool.library_resources(id) on delete cascade,
  progress_percent numeric(5,2) not null default 0 check (progress_percent between 0 and 100),
  last_opened_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, resource_id)
);

grant select, insert, update on eschool.library_resources to authenticated;
grant select, insert, update, delete on eschool.library_saved_resources to authenticated;
grant select, insert, update, delete on eschool.library_resource_progress to authenticated;

alter table eschool.library_resources enable row level security;
alter table eschool.library_saved_resources enable row level security;
alter table eschool.library_resource_progress enable row level security;

-- Users see published global resources and resources belonging to their own
-- active school. Library managers can also see their school's drafts/reviews.
drop policy if exists library_resources_read on eschool.library_resources;
create policy library_resources_read on eschool.library_resources
for select to authenticated
using (
  status = 'published'
  and (
    school_id is null
    or exists (
      select 1 from eschool.user_school_roles usr
      where usr.user_id = (select auth.uid())
        and usr.school_id = library_resources.school_id
        and usr.is_active = true
    )
  )
  or exists (
    select 1 from eschool.user_school_roles usr
    where usr.user_id = (select auth.uid())
      and usr.is_active = true
      and (
        usr.role = 'super_admin' and usr.school_id is null
        or usr.role = 'school_admin' and usr.school_id = library_resources.school_id
      )
  )
);

drop policy if exists library_resources_insert on eschool.library_resources;
create policy library_resources_insert on eschool.library_resources
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and (
    (school_id is null and exists (
      select 1 from eschool.user_school_roles usr
      where usr.user_id = (select auth.uid()) and usr.role = 'super_admin'
        and usr.school_id is null and usr.is_active = true
    ))
    or (school_id is not null and eschool.has_school_role(school_id, array['school_admin']))
    or (school_id is null and exists (
      select 1 from eschool.user_school_roles usr
      where usr.user_id = (select auth.uid()) and usr.role = 'super_admin'
        and usr.school_id is null and usr.is_active = true
    ))
  )
);

drop policy if exists library_resources_update on eschool.library_resources;
create policy library_resources_update on eschool.library_resources
for update to authenticated
using (
  exists (
    select 1 from eschool.user_school_roles usr
    where usr.user_id = (select auth.uid()) and usr.is_active = true
      and (
        usr.role = 'super_admin' and usr.school_id is null
        or usr.role = 'school_admin' and usr.school_id is not distinct from library_resources.school_id
      )
  )
)
with check (
  exists (
    select 1 from eschool.user_school_roles usr
    where usr.user_id = (select auth.uid()) and usr.is_active = true
      and (
        usr.role = 'super_admin' and usr.school_id is null
        or usr.role = 'school_admin' and usr.school_id is not distinct from library_resources.school_id
      )
  )
);

drop policy if exists library_saved_resources_owner on eschool.library_saved_resources;
create policy library_saved_resources_owner on eschool.library_saved_resources
for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from eschool.library_resources r
    where r.id = resource_id and r.status = 'published'
      and (r.school_id is null or exists (
        select 1 from eschool.user_school_roles usr
        where usr.user_id = (select auth.uid()) and usr.school_id = r.school_id and usr.is_active = true
      ))
  )
);

drop policy if exists library_resource_progress_owner on eschool.library_resource_progress;
create policy library_resource_progress_owner on eschool.library_resource_progress
for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from eschool.library_resources r
    where r.id = resource_id and r.status = 'published'
      and (r.school_id is null or exists (
        select 1 from eschool.user_school_roles usr
        where usr.user_id = (select auth.uid()) and usr.school_id = r.school_id and usr.is_active = true
      ))
  )
);

-- Private bucket. File access is governed by the catalogue rights decision,
-- not by a public URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eschool-library', 'eschool-library', false, 52428800,
        array['application/pdf','application/epub+zip','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists eschool_library_file_read on storage.objects;
create policy eschool_library_file_read on storage.objects
for select to authenticated
using (
  bucket_id = 'eschool-library'
  and split_part(name, '/', 1) ~* '^[0-9a-f-]{36}$'
  and exists (
    select 1 from eschool.library_resources r
    where r.id::text = split_part(storage.objects.name, '/', 1)
      and r.status = 'published'
      and r.rights_status in ('open_access_verified','licensed','permission_granted')
      and r.access_level in ('open','registered','institutional')
      and r.rights_evidence is not null
      and r.rights_reviewed_at is not null
      and (r.school_id is null or exists (
        select 1 from eschool.user_school_roles usr
        where usr.user_id = (select auth.uid())
          and usr.school_id = r.school_id and usr.is_active = true
      ))
  )
);

drop policy if exists eschool_library_file_admin_insert on storage.objects;
create policy eschool_library_file_admin_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'eschool-library'
  and split_part(name, '/', 1) ~* '^[0-9a-f-]{36}$'
  and exists (
    select 1 from eschool.library_resources r
    where r.id::text = split_part(storage.objects.name, '/', 1)
      and exists (
        select 1 from eschool.user_school_roles usr
        where usr.user_id = (select auth.uid()) and usr.is_active = true
          and (
            usr.role = 'super_admin' and usr.school_id is null
            or usr.role = 'school_admin' and usr.school_id is not distinct from r.school_id
          )
      )
  )
);

drop policy if exists eschool_library_file_admin_update on storage.objects;
create policy eschool_library_file_admin_update on storage.objects
for update to authenticated
using (
  bucket_id = 'eschool-library'
  and exists (
    select 1 from eschool.library_resources r
    where r.id::text = split_part(storage.objects.name, '/', 1)
      and exists (
        select 1 from eschool.user_school_roles usr
        where usr.user_id = (select auth.uid()) and usr.is_active = true
          and (
            usr.role = 'super_admin' and usr.school_id is null
            or usr.role = 'school_admin' and usr.school_id is not distinct from r.school_id
          )
      )
  )
)
with check (bucket_id = 'eschool-library');

drop policy if exists eschool_library_file_admin_delete on storage.objects;
create policy eschool_library_file_admin_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'eschool-library'
  and exists (
    select 1 from eschool.library_resources r
    where r.id::text = split_part(storage.objects.name, '/', 1)
      and exists (
        select 1 from eschool.user_school_roles usr
        where usr.user_id = (select auth.uid()) and usr.is_active = true
          and (
            usr.role = 'super_admin' and usr.school_id is null
            or usr.role = 'school_admin' and usr.school_id is not distinct from r.school_id
          )
      )
  )
);

comment on table eschool.library_resources is 'Native E-School digital library catalogue; global resources use null school_id, school resources are tenant-scoped.';
comment on table eschool.library_saved_resources is 'User-owned saved library resources.';
comment on table eschool.library_resource_progress is 'User-owned learning progress for published library resources.';
