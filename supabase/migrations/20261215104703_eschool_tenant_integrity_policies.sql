drop policy if exists school_calendar_events_admin_insert on eschool.school_calendar_events;
create policy school_calendar_events_admin_insert on eschool.school_calendar_events
for insert to authenticated with check (
  eschool.has_school_access(school_id, array['school_admin','super_admin']::text[])
  and (academic_year_id is null or exists (
    select 1 from eschool.academic_years ay
    where ay.id = school_calendar_events.academic_year_id and ay.school_id = school_calendar_events.school_id
  ))
  and (term_id is null or exists (
    select 1 from eschool.terms t
    where t.id = school_calendar_events.term_id
      and t.school_id = school_calendar_events.school_id
      and (school_calendar_events.academic_year_id is null or t.academic_year_id = school_calendar_events.academic_year_id)
  ))
  and (class_id is null or exists (
    select 1 from eschool.classes c
    where c.id = school_calendar_events.class_id and c.school_id = school_calendar_events.school_id
  ))
);

drop policy if exists class_timetable_entries_admin_insert on eschool.class_timetable_entries;
create policy class_timetable_entries_admin_insert on eschool.class_timetable_entries
for insert to authenticated with check (
  eschool.has_school_access(school_id, array['school_admin','super_admin']::text[])
  and exists (select 1 from eschool.academic_years ay where ay.id = class_timetable_entries.academic_year_id and ay.school_id = class_timetable_entries.school_id)
  and exists (select 1 from eschool.classes c where c.id = class_timetable_entries.class_id and c.school_id = class_timetable_entries.school_id)
  and exists (select 1 from eschool.subjects s where s.id = class_timetable_entries.subject_id and s.school_id = class_timetable_entries.school_id)
  and (teacher_id is null or exists (select 1 from eschool.teachers t where t.id = class_timetable_entries.teacher_id and t.school_id = class_timetable_entries.school_id))
  and (term_id is null or exists (
    select 1 from eschool.terms t where t.id = class_timetable_entries.term_id
      and t.school_id = class_timetable_entries.school_id
      and t.academic_year_id = class_timetable_entries.academic_year_id
  ))
);
