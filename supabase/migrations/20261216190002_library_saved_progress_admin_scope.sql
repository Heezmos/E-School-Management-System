-- Allow the platform Super Admin to save and track resources across schools.
drop policy if exists library_saved_resources_owner on eschool.library_saved_resources;
create policy library_saved_resources_owner on eschool.library_saved_resources
for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from eschool.library_resources r
    where r.id = resource_id and r.status = 'published'
      and (
        r.school_id is null
        or exists (
          select 1 from eschool.user_school_roles usr
          where usr.user_id = (select auth.uid()) and usr.is_active = true
            and (usr.school_id = r.school_id or usr.role = 'super_admin' and usr.school_id is null)
        )
      )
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
      and (
        r.school_id is null
        or exists (
          select 1 from eschool.user_school_roles usr
          where usr.user_id = (select auth.uid()) and usr.is_active = true
            and (usr.school_id = r.school_id or usr.role = 'super_admin' and usr.school_id is null)
        )
      )
  )
);
