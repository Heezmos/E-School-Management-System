create table if not exists eschool.dvl_reporting_outbox (
  id uuid primary key default gen_random_uuid(),
  source_key text not null default 'e-school' check (source_key = 'e-school'),
  event_id text not null unique,
  event_type text not null check (length(event_type) between 3 and 100),
  schema_version integer not null default 1 check (schema_version > 0),
  occurred_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  delivery_status text not null default 'pending' check (delivery_status in ('pending','delivered','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists dvl_reporting_outbox_pending_idx
  on eschool.dvl_reporting_outbox (next_attempt_at, created_at)
  where delivery_status in ('pending','failed');

alter table eschool.dvl_reporting_outbox enable row level security;
revoke all on table eschool.dvl_reporting_outbox from anon, authenticated;
grant all on table eschool.dvl_reporting_outbox to service_role;

create or replace function eschool.queue_dvl_reporting_event()
returns trigger
language plpgsql
security definer
set search_path = eschool, public
as $$
declare
  v_event_type text;
  v_payload jsonb;
  v_occurred_at timestamptz := now();
begin
  if tg_table_name = 'schools' then
    v_event_type := 'school.created';
    v_payload := jsonb_build_object('school_id', new.id, 'country', new.country, 'city', new.city, 'school_status', new.status);
  elsif tg_table_name = 'students' then
    v_event_type := 'student.created';
    v_payload := jsonb_build_object('school_id', new.school_id, 'student_record_id', new.id, 'student_status', new.status, 'admission_date', new.admission_date);
  elsif tg_table_name = 'student_enrollments' then
    v_event_type := case when tg_op = 'INSERT' then 'student.enrolled' else 'student.enrollment.updated' end;
    v_payload := jsonb_build_object('school_id', new.school_id, 'enrollment_id', new.id, 'academic_year_id', new.academic_year_id, 'class_id', new.class_id, 'enrollment_status', new.enrollment_status, 'promotion_status', new.promotion_status);
  elsif tg_table_name = 'fee_invoices' then
    v_event_type := 'invoice.issued';
    v_payload := jsonb_build_object('school_id', new.school_id, 'invoice_id', new.id, 'invoice_number', new.invoice_number, 'amount_due', new.amount_due, 'currency', new.currency, 'invoice_status', new.status, 'financial_scope', 'school_fee_receivable_not_dvl_revenue');
  elsif tg_table_name = 'fee_payments' then
    v_event_type := 'payment.succeeded';
    v_payload := jsonb_build_object('school_id', new.school_id, 'payment_id', new.id, 'invoice_id', new.invoice_id, 'amount', new.amount, 'currency', new.currency, 'paid_at', new.paid_at, 'payment_method', new.payment_method, 'financial_scope', 'school_fee_collection_not_dvl_revenue');
    v_occurred_at := new.paid_at;
  elsif tg_table_name = 'school_subscriptions' then
    v_event_type := 'subscription.changed';
    v_payload := jsonb_build_object('school_id', new.school_id, 'subscription_id', new.id, 'subscription_status', new.status, 'starts_at', new.starts_at, 'ends_at', new.ends_at, 'contract_amount', new.amount, 'currency', new.currency, 'financial_scope', 'contract_value_not_cash_received');
  else
    return new;
  end if;

  insert into eschool.dvl_reporting_outbox (event_id, event_type, occurred_at, payload)
  values (tg_table_name || ':' || new.id::text || ':' || txid_current()::text, v_event_type, v_occurred_at, v_payload)
  on conflict (event_id) do nothing;
  return new;
end;
$$;

drop trigger if exists dvl_report_school_created on eschool.schools;
create trigger dvl_report_school_created after insert on eschool.schools for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_student_created on eschool.students;
create trigger dvl_report_student_created after insert on eschool.students for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_student_enrollment on eschool.student_enrollments;
create trigger dvl_report_student_enrollment after insert or update on eschool.student_enrollments for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_fee_invoice on eschool.fee_invoices;
create trigger dvl_report_fee_invoice after insert on eschool.fee_invoices for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_fee_payment on eschool.fee_payments;
create trigger dvl_report_fee_payment after insert on eschool.fee_payments for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_school_subscription on eschool.school_subscriptions;
create trigger dvl_report_school_subscription after insert or update on eschool.school_subscriptions for each row execute function eschool.queue_dvl_reporting_event();
