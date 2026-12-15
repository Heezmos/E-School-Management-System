
alter table eschool.platform_settings
  add column if not exists category text not null default 'general',
  add column if not exists label text not null default '';
update eschool.platform_settings
set category = case setting_key
  when 'school_application_enabled' then 'registration'
  when 'pass_mark' then 'academics'
  when 'attendance_risk_threshold' then 'attendance'
  else category end,
    label = case setting_key
  when 'school_application_enabled' then 'School applications enabled'
  when 'pass_mark' then 'Pass mark'
  when 'attendance_risk_threshold' then 'Attendance risk threshold'
  else coalesce(nullif(label,''), setting_key) end;

alter table eschool.support_tickets
  add column if not exists created_by uuid,
  add column if not exists resolution_summary text;

do $$ begin
  if not exists(select 1 from pg_constraint where conname='support_tickets_created_by_profiles_fkey' and conrelid='eschool.support_tickets'::regclass) then
    alter table eschool.support_tickets add constraint support_tickets_created_by_profiles_fkey
      foreign key(created_by) references eschool.profiles(id) on delete set null;
  end if;
  if not exists(select 1 from pg_constraint where conname='support_ticket_messages_sender_profiles_fkey' and conrelid='eschool.support_ticket_messages'::regclass) then
    alter table eschool.support_ticket_messages add constraint support_ticket_messages_sender_profiles_fkey
      foreign key(sender_id) references eschool.profiles(id) on delete cascade;
  end if;
end $$;
