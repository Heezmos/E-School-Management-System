
alter table eschool.assessment_categories add column if not exists status text not null default 'active';
alter table eschool.guardians add column if not exists status text not null default 'active';
alter table eschool.subscription_plans
  add column if not exists code text,
  add column if not exists description text,
  add column if not exists setup_fee numeric(12,2) not null default 0,
  add column if not exists features text[] not null default '{}',
  add column if not exists max_students integer,
  add column if not exists max_teachers integer,
  add column if not exists is_active boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();
create unique index if not exists subscription_plans_code_uidx on eschool.subscription_plans(code) where code is not null;
alter table eschool.announcements
  add column if not exists audience_scope text not null default 'school',
  add column if not exists audience_roles text[] not null default '{}',
  add column if not exists class_id uuid,
  add column if not exists priority text not null default 'normal',
  add column if not exists status text not null default 'published',
  add column if not exists publish_at timestamptz not null default now(),
  add column if not exists expires_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$ begin
  if not exists(select 1 from pg_constraint where conname='announcements_class_id_fkey' and conrelid='eschool.announcements'::regclass) then
    alter table eschool.announcements add constraint announcements_class_id_fkey foreign key(class_id) references eschool.classes(id) on delete set null;
  end if;
  if not exists(select 1 from pg_constraint where conname='assessment_categories_status_check' and conrelid='eschool.assessment_categories'::regclass) then
    alter table eschool.assessment_categories add constraint assessment_categories_status_check check(status in ('active','inactive'));
  end if;
  if not exists(select 1 from pg_constraint where conname='guardians_status_check' and conrelid='eschool.guardians'::regclass) then
    alter table eschool.guardians add constraint guardians_status_check check(status in ('active','inactive'));
  end if;
  if not exists(select 1 from pg_constraint where conname='announcements_audience_scope_check' and conrelid='eschool.announcements'::regclass) then
    alter table eschool.announcements add constraint announcements_audience_scope_check check(audience_scope in ('school','roles','class'));
  end if;
  if not exists(select 1 from pg_constraint where conname='announcements_priority_check' and conrelid='eschool.announcements'::regclass) then
    alter table eschool.announcements add constraint announcements_priority_check check(priority in ('normal','important','urgent'));
  end if;
  if not exists(select 1 from pg_constraint where conname='announcements_status_check' and conrelid='eschool.announcements'::regclass) then
    alter table eschool.announcements add constraint announcements_status_check check(status in ('draft','published','archived'));
  end if;
end $$;

create table if not exists eschool.school_applications(
 id uuid primary key default gen_random_uuid(), school_name text not null, school_code text,
 contact_name text not null, contact_email text not null, contact_phone text, address text, city text,
 country text not null default 'Sierra Leone', notes text,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 reviewed_by uuid references auth.users(id) on delete set null, reviewed_at timestamptz,
 approved_school_id uuid references eschool.schools(id) on delete set null,
 provisioned_user_id uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists school_applications_contact_created_idx on eschool.school_applications(lower(contact_email),created_at desc);
create unique index if not exists school_applications_school_code_uidx on eschool.school_applications(upper(school_code)) where school_code is not null;

create table if not exists eschool.platform_settings(
 id uuid primary key default gen_random_uuid(), setting_key text not null unique, value jsonb not null,
 description text, is_public boolean not null default false,
 updated_by uuid references auth.users(id) on delete set null, updated_at timestamptz not null default now()
);

create table if not exists eschool.support_tickets(
 id uuid primary key default gen_random_uuid(),
 ticket_number text not null unique default ('ES-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))),
 school_id uuid not null references eschool.schools(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 subject text not null, category text not null default 'other',
 priority text not null default 'normal' check(priority in ('low','normal','medium','high','urgent')),
 status text not null default 'open' check(status in ('open','in_progress','waiting_on_school','resolved','closed')),
 description text not null, last_response_at timestamptz, resolved_at timestamptz, closed_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists support_tickets_school_created_idx on eschool.support_tickets(school_id,created_at desc);

create table if not exists eschool.support_ticket_messages(
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references eschool.support_tickets(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 sender_role text not null default 'school_admin' check(sender_role in ('school_admin','super_admin')),
 message text not null, is_internal boolean not null default false, created_at timestamptz not null default now()
);
create index if not exists support_ticket_messages_ticket_created_idx on eschool.support_ticket_messages(ticket_id,created_at);

create table if not exists eschool.announcement_notifications(
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references eschool.schools(id) on delete cascade,
 announcement_id uuid not null references eschool.announcements(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 read_at timestamptz, created_at timestamptz not null default now(),
 unique(announcement_id,user_id)
);
create index if not exists announcement_notifications_user_unread_idx on eschool.announcement_notifications(user_id,read_at,created_at desc);

create table if not exists eschool.school_calendar_events(
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references eschool.schools(id) on delete cascade,
 academic_year_id uuid references eschool.academic_years(id) on delete set null,
 term_id uuid references eschool.terms(id) on delete set null,
 class_id uuid references eschool.classes(id) on delete set null,
 title text not null, description text, event_type text not null default 'general',
 starts_at timestamptz not null, ends_at timestamptz,
 status text not null default 'published' check(status in ('draft','published','cancelled')),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(ends_at is null or ends_at>starts_at)
);
create index if not exists school_calendar_events_school_start_idx on eschool.school_calendar_events(school_id,starts_at);

create table if not exists eschool.class_timetable_entries(
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references eschool.schools(id) on delete cascade,
 academic_year_id uuid not null references eschool.academic_years(id) on delete cascade,
 term_id uuid references eschool.terms(id) on delete set null,
 class_id uuid not null references eschool.classes(id) on delete cascade,
 subject_id uuid not null references eschool.subjects(id) on delete restrict,
 teacher_id uuid references eschool.teachers(id) on delete set null,
 day_of_week smallint not null check(day_of_week between 1 and 7),
 start_time time not null, end_time time not null, room text,
 created_by uuid references auth.users(id) on delete set null,
 status text not null default 'active' check(status in ('active','inactive')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(end_time>start_time)
);
create unique index if not exists class_timetable_entries_slot_uidx on eschool.class_timetable_entries(school_id,academic_year_id,class_id,day_of_week,start_time);
create index if not exists class_timetable_entries_school_day_idx on eschool.class_timetable_entries(school_id,day_of_week,start_time);

create table if not exists eschool.teacher_remarks(
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references eschool.schools(id) on delete cascade,
 student_id uuid not null references eschool.students(id) on delete cascade,
 teacher_id uuid not null references eschool.teachers(id) on delete restrict,
 academic_year_id uuid not null references eschool.academic_years(id) on delete cascade,
 term_id uuid not null references eschool.terms(id) on delete cascade,
 class_id uuid not null references eschool.classes(id) on delete cascade,
 subject_id uuid references eschool.subjects(id) on delete set null,
 remark_type text not null default 'development', remark text not null,
 visibility text not null default 'parent_student' check(visibility in ('parent_student','school_only')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists teacher_remarks_student_created_idx on eschool.teacher_remarks(student_id,created_at desc);
create index if not exists teacher_remarks_school_class_idx on eschool.teacher_remarks(school_id,class_id,created_at desc);

create table if not exists eschool.grading_scales(
 id uuid primary key default gen_random_uuid(), school_id uuid not null references eschool.schools(id) on delete cascade,
 name text not null, status text not null default 'active' check(status in ('active','inactive')),
 is_default boolean not null default false, created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(school_id,name)
);
create table if not exists eschool.grade_bands(
 id uuid primary key default gen_random_uuid(),
 grading_scale_id uuid not null references eschool.grading_scales(id) on delete cascade,
 letter_grade text not null, min_score numeric(5,2) not null, max_score numeric(5,2) not null,
 grade_point numeric(4,2), remark text, created_at timestamptz not null default now(),
 check(min_score>=0 and max_score<=100 and min_score<=max_score),
 unique(grading_scale_id,letter_grade)
);

create table if not exists eschool.student_subject_results(
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references eschool.schools(id) on delete cascade,
 student_id uuid not null references eschool.students(id) on delete cascade,
 academic_year_id uuid not null references eschool.academic_years(id) on delete cascade,
 term_id uuid not null references eschool.terms(id) on delete cascade,
 class_id uuid not null references eschool.classes(id) on delete cascade,
 subject_id uuid not null references eschool.subjects(id) on delete restrict,
 total_weighted_score numeric(7,2) not null default 0, percentage numeric(5,2) not null default 0,
 grade_band_id uuid references eschool.grade_bands(id) on delete set null,
 status text not null default 'calculated' check(status in ('calculated','approved','published')),
 calculated_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(school_id,student_id,academic_year_id,term_id,class_id,subject_id)
);
create index if not exists student_subject_results_school_term_idx on eschool.student_subject_results(school_id,academic_year_id,term_id,class_id);

create table if not exists eschool.report_cards(
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references eschool.schools(id) on delete cascade,
 student_id uuid not null references eschool.students(id) on delete cascade,
 academic_year_id uuid not null references eschool.academic_years(id) on delete cascade,
 term_id uuid not null references eschool.terms(id) on delete cascade,
 class_id uuid not null references eschool.classes(id) on delete cascade,
 overall_percentage numeric(5,2), overall_grade text, class_position integer,
 attendance_percentage numeric(5,2), promotion_status text, general_remark text,
 status text not null default 'generated' check(status in ('draft','generated','approved','published')),
 generated_at timestamptz not null default now(), approved_at timestamptz,
 approved_by uuid references auth.users(id) on delete set null, published_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(school_id,student_id,academic_year_id,term_id,class_id)
);
create index if not exists report_cards_school_term_status_idx on eschool.report_cards(school_id,academic_year_id,term_id,status);

create table if not exists eschool.report_card_subjects(
 id uuid primary key default gen_random_uuid(),
 report_card_id uuid not null references eschool.report_cards(id) on delete cascade,
 subject_id uuid not null references eschool.subjects(id) on delete restrict,
 percentage numeric(5,2) not null default 0, grade text, position integer, teacher_remark text,
 created_at timestamptz not null default now(), unique(report_card_id,subject_id)
);
create index if not exists report_card_subjects_card_idx on eschool.report_card_subjects(report_card_id);

do $$ begin
 if not exists(select 1 from pg_constraint where conname='user_school_roles_profiles_user_id_fkey' and conrelid='eschool.user_school_roles'::regclass) then
  alter table eschool.user_school_roles add constraint user_school_roles_profiles_user_id_fkey foreign key(user_id) references eschool.profiles(id) on delete cascade;
 end if;
 if not exists(select 1 from pg_constraint where conname='audit_logs_profiles_user_id_fkey' and conrelid='eschool.audit_logs'::regclass) then
  alter table eschool.audit_logs add constraint audit_logs_profiles_user_id_fkey foreign key(user_id) references eschool.profiles(id) on delete set null;
 end if;
 if not exists(select 1 from pg_constraint where conname='audit_logs_profiles_actor_id_fkey' and conrelid='eschool.audit_logs'::regclass) then
  alter table eschool.audit_logs add constraint audit_logs_profiles_actor_id_fkey foreign key(actor_id) references eschool.profiles(id) on delete set null;
 end if;
 if not exists(select 1 from pg_constraint where conname='teachers_profiles_profile_id_fkey' and conrelid='eschool.teachers'::regclass) then
  alter table eschool.teachers add constraint teachers_profiles_profile_id_fkey foreign key(profile_id) references eschool.profiles(id) on delete set null;
 end if;
 if not exists(select 1 from pg_constraint where conname='students_profiles_profile_id_fkey' and conrelid='eschool.students'::regclass) then
  alter table eschool.students add constraint students_profiles_profile_id_fkey foreign key(profile_id) references eschool.profiles(id) on delete set null;
 end if;
 if not exists(select 1 from pg_constraint where conname='guardians_profiles_profile_id_fkey' and conrelid='eschool.guardians'::regclass) then
  alter table eschool.guardians add constraint guardians_profiles_profile_id_fkey foreign key(profile_id) references eschool.profiles(id) on delete set null;
 end if;
end $$;

create or replace function eschool.user_can_view_student(p_student_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from eschool.students s where s.id=p_student_id and s.profile_id=auth.uid())
 or exists(select 1 from eschool.student_guardians sg join eschool.guardians g on g.id=sg.guardian_id
           where sg.student_id=p_student_id and coalesce(g.profile_id,g.user_id)=auth.uid());
$$;
revoke all on function eschool.user_can_view_student(uuid) from public,anon;
grant execute on function eschool.user_can_view_student(uuid) to authenticated,service_role;

alter table eschool.school_applications enable row level security;
alter table eschool.platform_settings enable row level security;
alter table eschool.support_tickets enable row level security;
alter table eschool.support_ticket_messages enable row level security;
alter table eschool.announcement_notifications enable row level security;
alter table eschool.school_calendar_events enable row level security;
alter table eschool.class_timetable_entries enable row level security;
alter table eschool.teacher_remarks enable row level security;
alter table eschool.grading_scales enable row level security;
alter table eschool.grade_bands enable row level security;
alter table eschool.student_subject_results enable row level security;
alter table eschool.report_cards enable row level security;
alter table eschool.report_card_subjects enable row level security;

revoke all on table eschool.school_applications from anon,authenticated;
grant all on table eschool.school_applications to service_role;
revoke all on table eschool.platform_settings from anon,authenticated;
grant select on table eschool.platform_settings to authenticated;
grant all on table eschool.platform_settings to service_role;
grant select on table eschool.support_tickets,eschool.support_ticket_messages to authenticated;
grant all on table eschool.support_tickets,eschool.support_ticket_messages to service_role;
grant select,update on table eschool.announcement_notifications to authenticated;
grant all on table eschool.announcement_notifications to service_role;
grant select,insert,delete on table eschool.school_calendar_events,eschool.class_timetable_entries to authenticated;
grant all on table eschool.school_calendar_events,eschool.class_timetable_entries to service_role;
grant select on table eschool.teacher_remarks,eschool.grading_scales,eschool.grade_bands,eschool.student_subject_results,eschool.report_cards,eschool.report_card_subjects to authenticated;
grant all on table eschool.teacher_remarks,eschool.grading_scales,eschool.grade_bands,eschool.student_subject_results,eschool.report_cards,eschool.report_card_subjects to service_role;

drop policy if exists platform_settings_public_read on eschool.platform_settings;
create policy platform_settings_public_read on eschool.platform_settings for select to authenticated using(is_public=true);
drop policy if exists support_tickets_school_admin_read on eschool.support_tickets;
create policy support_tickets_school_admin_read on eschool.support_tickets for select to authenticated using(eschool.has_school_access(school_id,array['school_admin']::text[]));
drop policy if exists support_ticket_messages_school_admin_read on eschool.support_ticket_messages;
create policy support_ticket_messages_school_admin_read on eschool.support_ticket_messages for select to authenticated using(
 is_internal=false and exists(select 1 from eschool.support_tickets t where t.id=ticket_id and eschool.has_school_access(t.school_id,array['school_admin']::text[]))
);
drop policy if exists announcement_notifications_own_read on eschool.announcement_notifications;
create policy announcement_notifications_own_read on eschool.announcement_notifications for select to authenticated using(user_id=auth.uid() and eschool.has_school_access(school_id));
drop policy if exists announcement_notifications_own_update on eschool.announcement_notifications;
create policy announcement_notifications_own_update on eschool.announcement_notifications for update to authenticated
 using(user_id=auth.uid() and eschool.has_school_access(school_id))
 with check(user_id=auth.uid() and eschool.has_school_access(school_id));
drop policy if exists school_calendar_events_school_read on eschool.school_calendar_events;
create policy school_calendar_events_school_read on eschool.school_calendar_events for select to authenticated using(eschool.has_school_access(school_id));
drop policy if exists school_calendar_events_admin_insert on eschool.school_calendar_events;
create policy school_calendar_events_admin_insert on eschool.school_calendar_events for insert to authenticated with check(eschool.has_school_access(school_id,array['school_admin','super_admin']::text[]));
drop policy if exists school_calendar_events_admin_delete on eschool.school_calendar_events;
create policy school_calendar_events_admin_delete on eschool.school_calendar_events for delete to authenticated using(eschool.has_school_access(school_id,array['school_admin','super_admin']::text[]));
drop policy if exists class_timetable_entries_school_read on eschool.class_timetable_entries;
create policy class_timetable_entries_school_read on eschool.class_timetable_entries for select to authenticated using(eschool.has_school_access(school_id));
drop policy if exists class_timetable_entries_admin_insert on eschool.class_timetable_entries;
create policy class_timetable_entries_admin_insert on eschool.class_timetable_entries for insert to authenticated with check(eschool.has_school_access(school_id,array['school_admin','super_admin']::text[]));
drop policy if exists class_timetable_entries_admin_delete on eschool.class_timetable_entries;
create policy class_timetable_entries_admin_delete on eschool.class_timetable_entries for delete to authenticated using(eschool.has_school_access(school_id,array['school_admin','super_admin']::text[]));
drop policy if exists teacher_remarks_school_and_family_read on eschool.teacher_remarks;
create policy teacher_remarks_school_and_family_read on eschool.teacher_remarks for select to authenticated using(
 eschool.has_school_access(school_id,array['super_admin','school_admin','teacher']::text[])
 or (visibility='parent_student' and eschool.user_can_view_student(student_id))
);
drop policy if exists grading_scales_school_read on eschool.grading_scales;
create policy grading_scales_school_read on eschool.grading_scales for select to authenticated using(eschool.has_school_access(school_id));
drop policy if exists grade_bands_school_read on eschool.grade_bands;
create policy grade_bands_school_read on eschool.grade_bands for select to authenticated using(
 exists(select 1 from eschool.grading_scales gs where gs.id=grading_scale_id and eschool.has_school_access(gs.school_id))
);
drop policy if exists student_subject_results_staff_read on eschool.student_subject_results;
create policy student_subject_results_staff_read on eschool.student_subject_results for select to authenticated using(
 eschool.has_school_access(school_id,array['super_admin','school_admin','teacher']::text[])
);
drop policy if exists report_cards_school_and_family_read on eschool.report_cards;
create policy report_cards_school_and_family_read on eschool.report_cards for select to authenticated using(
 eschool.has_school_access(school_id,array['super_admin','school_admin','teacher']::text[])
 or (status='published' and eschool.user_can_view_student(student_id))
);
drop policy if exists report_card_subjects_school_and_family_read on eschool.report_card_subjects;
create policy report_card_subjects_school_and_family_read on eschool.report_card_subjects for select to authenticated using(
 exists(select 1 from eschool.report_cards rc where rc.id=report_card_id and (
   eschool.has_school_access(rc.school_id,array['super_admin','school_admin','teacher']::text[])
   or (rc.status='published' and eschool.user_can_view_student(rc.student_id))
 ))
);

insert into eschool.platform_settings(setting_key,value,description,is_public) values
 ('school_application_enabled','true'::jsonb,'Controls whether public school applications are accepted.',false),
 ('pass_mark','50'::jsonb,'Default pass-mark reference used by school analytics.',true),
 ('attendance_risk_threshold','75'::jsonb,'Attendance percentage below which a learner is flagged for review.',true)
on conflict(setting_key) do nothing;
