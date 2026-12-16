-- Tighten storage update checks: both the old and new object path must
-- remain attached to a resource managed by the current administrator.
drop policy if exists eschool_library_file_admin_update on storage.objects;
create policy eschool_library_file_admin_update on storage.objects
for update to authenticated
using (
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
)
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

-- A platform administrator can review any school resource, while ordinary
-- authenticated readers remain limited to their own school's materials.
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
      and (
        (r.access_level <> 'institutional' and r.school_id is null)
        or exists (
          select 1 from eschool.user_school_roles usr
          where usr.user_id = (select auth.uid()) and usr.is_active = true
            and (
              usr.role = 'super_admin' and usr.school_id is null
              or usr.school_id = r.school_id
            )
        )
      )
  )
);
