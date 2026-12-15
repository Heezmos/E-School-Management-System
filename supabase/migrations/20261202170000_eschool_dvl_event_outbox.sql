-- E-School -> DVL Management Hub transactional event outbox.
-- Target schema is eschool; apply only after the E-School baseline creates
-- eschool.school_subscriptions and eschool.subscription_payments.
-- Export platform subscription/payment facts only; never student, guardian,
-- teacher, school-user identity, or academic records.
create table if not exists eschool.eschool_dvl_event_outbox (
  id bigint generated always as identity primary key,
  event_id text not null unique,
  event_type text not null,
  occurred_at timestamptz not null default now(),
  currency text,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  delivery_status text not null default 'pending' check (delivery_status in ('pending','delivered','failed','held')),
  attempts integer not null default 0 check (attempts >= 0),
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index if not exists eschool_dvl_outbox_pending_idx on eschool.eschool_dvl_event_outbox(created_at) where delivery_status in ('pending','failed');
alter table eschool.eschool_dvl_event_outbox enable row level security;
revoke all on eschool.eschool_dvl_event_outbox from public, anon, authenticated;
grant usage on schema eschool to service_role;
grant all on eschool.eschool_dvl_event_outbox to service_role;

create or replace function eschool.eschool_queue_dvl_event()
returns trigger language plpgsql security definer set search_path=pg_catalog,eschool,pg_temp as $$
declare
  row_data jsonb := to_jsonb(new);
  event_kind text;
  event_payload jsonb;
  event_key text;
  event_time timestamptz := now();
  currency_code text;
begin
  if tg_table_name='subscription_payments' then
    event_kind := case lower(coalesce(row_data->>'status','pending'))
      when 'paid' then 'payment.succeeded'
      when 'refunded' then 'payment.refunded'
      else 'payment.updated' end;
    event_payload := jsonb_strip_nulls(jsonb_build_object(
      'payment_id',row_data->>'id','school_subscription_id',row_data->>'school_subscription_id',
      'school_id',row_data->>'school_id','amount',row_data->>'amount','currency',row_data->>'currency',
      'payment_date',row_data->>'payment_date','payment_method',row_data->>'payment_method',
      'reference',row_data->>'reference','period_start',row_data->>'period_start',
      'period_end',row_data->>'period_end','status',row_data->>'status'));
    currency_code := upper(nullif(row_data->>'currency',''));
    event_time := coalesce(nullif(row_data->>'payment_date','')::date::timestamptz,now());
    event_key := 'eschool:payment:'||coalesce(row_data->>'id','unknown')||':'||event_kind||':'||md5(event_payload::text);
  elsif tg_table_name='school_subscriptions' then
    event_kind := 'subscription.updated';
    event_payload := jsonb_strip_nulls(jsonb_build_object(
      'subscription_id',row_data->>'id','school_id',row_data->>'school_id',
      'plan_id',row_data->>'plan_id','status',row_data->>'status',
      'starts_at',row_data->>'starts_at','ends_at',row_data->>'ends_at',
      'amount',row_data->>'amount','currency',row_data->>'currency'));
    currency_code := upper(nullif(row_data->>'currency',''));
    event_time := coalesce(nullif(row_data->>'updated_at','')::timestamptz,nullif(row_data->>'created_at','')::timestamptz,now());
    event_key := 'eschool:subscription:'||coalesce(row_data->>'id','unknown')||':'||md5(event_payload::text);
  else return new;
  end if;
  insert into eschool.eschool_dvl_event_outbox(event_id,event_type,occurred_at,currency,payload)
  values(event_key,event_kind,event_time,currency_code,event_payload)
  on conflict(event_id) do nothing;
  return new;
end;
$$;

drop trigger if exists eschool_dvl_payment_event on eschool.subscription_payments;
create trigger eschool_dvl_payment_event after insert or update on eschool.subscription_payments for each row execute function eschool.eschool_queue_dvl_event();
drop trigger if exists eschool_dvl_subscription_event on eschool.school_subscriptions;
create trigger eschool_dvl_subscription_event after insert or update on eschool.school_subscriptions for each row execute function eschool.eschool_queue_dvl_event();
revoke all on function eschool.eschool_queue_dvl_event() from public, anon, authenticated, service_role;

create or replace function eschool.eschool_claim_dvl_events(p_limit integer default 20)
returns table(id bigint,event_id text,event_type text,occurred_at timestamptz,currency text,payload jsonb,attempts integer)
language plpgsql security definer set search_path=pg_catalog,eschool,pg_temp as $$
begin
 return query
 with candidates as (
  select o.id from eschool.eschool_dvl_event_outbox o
  where o.delivery_status in ('pending','failed') and o.attempts<12
  order by o.created_at for update skip locked
  limit greatest(1,least(coalesce(p_limit,20),50))
 )
 update eschool.eschool_dvl_event_outbox o
 set attempts=o.attempts+1,last_attempt_at=now(),last_error=null
 from candidates c where o.id=c.id
 returning o.id,o.event_id,o.event_type,o.occurred_at,o.currency,o.payload,o.attempts;
end;
$$;
revoke all on function eschool.eschool_claim_dvl_events(integer) from public,anon,authenticated;
grant execute on function eschool.eschool_claim_dvl_events(integer) to service_role;
comment on table eschool.eschool_dvl_event_outbox is 'Service-role-only transactional outbox for E-School platform subscription and subscription-payment events; not a financial ledger.';
