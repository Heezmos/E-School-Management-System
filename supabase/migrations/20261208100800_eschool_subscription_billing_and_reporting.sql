-- E-School subscription billing fields and verified payment ledger for DVL reporting.
alter table eschool.subscription_plans
  add column if not exists price numeric(14,2) not null default 0,
  add column if not exists currency text not null default 'SLE',
  add column if not exists billing_cycle text not null default 'monthly',
  add column if not exists trial_days integer not null default 14;

alter table eschool.school_subscriptions
  add column if not exists amount numeric(14,2) not null default 0,
  add column if not exists currency text not null default 'SLE',
  add column if not exists notes text,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

do $$ begin
  if not exists (select 1 from pg_constraint where conname='subscription_plans_billing_cycle_check') then
    alter table eschool.subscription_plans add constraint subscription_plans_billing_cycle_check check (billing_cycle in ('monthly','termly','annual'));
  end if;
  if not exists (select 1 from pg_constraint where conname='subscription_plans_price_nonnegative_check') then
    alter table eschool.subscription_plans add constraint subscription_plans_price_nonnegative_check check (price >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname='school_subscriptions_amount_nonnegative_check') then
    alter table eschool.school_subscriptions add constraint school_subscriptions_amount_nonnegative_check check (amount >= 0);
  end if;
end $$;

create table if not exists eschool.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  school_subscription_id uuid not null references eschool.school_subscriptions(id) on delete restrict,
  school_id uuid not null references eschool.schools(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'SLE' check (currency ~ '^[A-Z]{3}$'),
  payment_date date not null default current_date,
  payment_method text,
  reference text,
  period_start date,
  period_end date,
  status text not null default 'paid' check (status in ('paid','pending','failed','refunded')),
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint subscription_payments_period_check check (period_start is null or period_end is null or period_end >= period_start)
);

create unique index if not exists subscription_payments_school_reference_unique
  on eschool.subscription_payments(school_id, reference)
  where reference is not null and length(trim(reference)) > 0;
create index if not exists subscription_payments_date_idx
  on eschool.subscription_payments(payment_date desc, school_id);

alter table eschool.subscription_payments enable row level security;
revoke all on table eschool.subscription_payments from anon, authenticated;
grant all on table eschool.subscription_payments to service_role;
drop policy if exists subscription_payments_super_admin_read on eschool.subscription_payments;
create policy subscription_payments_super_admin_read
  on eschool.subscription_payments for select to authenticated
  using (eschool.has_school_role(school_id, array['super_admin']::text[]));

create or replace function eschool.queue_dvl_reporting_event()
returns trigger language plpgsql security definer set search_path = eschool, public
as $$
declare v_event_type text; v_payload jsonb; v_occurred_at timestamptz := now();
begin
  if tg_table_name = 'schools' then
    v_event_type := 'school.created';
    v_payload := jsonb_build_object('school_id',new.id,'country',new.country,'city',new.city,'school_status',new.status);
  elsif tg_table_name = 'students' then
    v_event_type := 'student.created';
    v_payload := jsonb_build_object('school_id',new.school_id,'student_record_id',new.id,'student_status',new.status,'admission_date',new.admission_date);
  elsif tg_table_name = 'student_enrollments' then
    v_event_type := case when tg_op='INSERT' then 'student.enrolled' else 'student.enrollment.updated' end;
    v_payload := jsonb_build_object('school_id',new.school_id,'enrollment_id',new.id,'academic_year_id',new.academic_year_id,'class_id',new.class_id,'enrollment_status',new.enrollment_status,'promotion_status',new.promotion_status);
  elsif tg_table_name = 'fee_invoices' then
    v_event_type := 'invoice.issued';
    v_payload := jsonb_build_object('school_id',new.school_id,'invoice_id',new.id,'invoice_number',new.invoice_number,'amount_due',new.amount_due,'currency',new.currency,'invoice_status',new.status,'financial_scope','school_fee_receivable_not_dvl_revenue');
  elsif tg_table_name = 'fee_payments' then
    v_event_type := 'payment.succeeded';
    v_payload := jsonb_build_object('school_id',new.school_id,'payment_id',new.id,'invoice_id',new.invoice_id,'amount',new.amount,'currency',new.currency,'paid_at',new.paid_at,'payment_method',new.payment_method,'financial_scope','school_fee_collection_not_dvl_revenue');
    v_occurred_at := new.paid_at;
  elsif tg_table_name = 'school_subscriptions' then
    v_event_type := 'subscription.changed';
    v_payload := jsonb_build_object('school_id',new.school_id,'subscription_id',new.id,'subscription_status',new.status,'starts_at',new.starts_at,'ends_at',new.ends_at,'contract_amount',new.amount,'currency',new.currency,'financial_scope','contract_value_not_cash_received');
  elsif tg_table_name = 'subscription_payments' then
    v_event_type := case when new.status='refunded' then 'subscription.payment.refunded' else 'subscription.payment.recorded' end;
    v_payload := jsonb_build_object('school_id',new.school_id,'subscription_id',new.school_subscription_id,'payment_id',new.id,'amount',new.amount,'currency',new.currency,'payment_date',new.payment_date,'payment_method',new.payment_method,'reference',new.reference,'payment_status',new.status,'financial_scope','dvl_subscription_cash_receipt_requires_status_paid');
    v_occurred_at := new.payment_date::timestamptz;
  else return new;
  end if;
  insert into eschool.dvl_reporting_outbox(event_id,event_type,occurred_at,payload)
  values(tg_table_name||':'||new.id::text||':'||txid_current()::text,v_event_type,v_occurred_at,v_payload)
  on conflict(event_id) do nothing;
  return new;
end; $$;

drop trigger if exists dvl_report_subscription_payment on eschool.subscription_payments;
create trigger dvl_report_subscription_payment after insert on eschool.subscription_payments
for each row execute function eschool.queue_dvl_reporting_event();
