-- Extend DVL executive reporting to lifecycle updates for school, student,
-- fee invoice and subscription payment records. No student PII is exported.
create or replace function eschool.queue_dvl_reporting_event()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_event_type text; v_payload jsonb; v_occurred_at timestamptz := pg_catalog.now();
begin
  if tg_table_name='schools' then
    v_event_type := case when tg_op='INSERT' then 'school.created' else 'school.updated' end;
    v_payload := pg_catalog.jsonb_build_object('school_id',new.id,'country',new.country,'city',new.city,'school_status',new.status);
  elsif tg_table_name='students' then
    v_event_type := case when tg_op='INSERT' then 'student.created' else 'student.updated' end;
    v_payload := pg_catalog.jsonb_build_object('school_id',new.school_id,'student_record_id',new.id,'student_status',new.status,'admission_date',new.admission_date);
  elsif tg_table_name='student_enrollments' then
    v_event_type := case when tg_op='INSERT' then 'student.enrolled' else 'student.enrollment.updated' end;
    v_payload := pg_catalog.jsonb_build_object('school_id',new.school_id,'enrollment_id',new.id,'academic_year_id',new.academic_year_id,'class_id',new.class_id,'enrollment_status',new.enrollment_status,'promotion_status',new.promotion_status);
  elsif tg_table_name='fee_invoices' then
    v_event_type := case when tg_op='INSERT' then 'invoice.issued' else 'invoice.updated' end;
    v_payload := pg_catalog.jsonb_build_object('school_id',new.school_id,'invoice_id',new.id,'invoice_number',new.invoice_number,'amount_due',new.amount_due,'currency',new.currency,'invoice_status',new.status,'financial_scope','school_fee_receivable_not_dvl_revenue');
  elsif tg_table_name='fee_payments' then
    v_event_type := 'payment.succeeded';
    v_payload := pg_catalog.jsonb_build_object('school_id',new.school_id,'payment_id',new.id,'invoice_id',new.invoice_id,'amount',new.amount,'currency',new.currency,'paid_at',new.paid_at,'payment_method',new.payment_method,'financial_scope','school_fee_collection_not_dvl_revenue');
    v_occurred_at := new.paid_at;
  elsif tg_table_name='school_subscriptions' then
    v_event_type := 'subscription.changed';
    v_payload := pg_catalog.jsonb_build_object('school_id',new.school_id,'subscription_id',new.id,'subscription_status',new.status,'starts_at',new.starts_at,'ends_at',new.ends_at,'contract_amount',new.amount,'currency',new.currency,'financial_scope','contract_value_not_cash_received');
  elsif tg_table_name='subscription_payments' then
    v_event_type := case when new.status='refunded' then 'subscription.payment.refunded' else 'subscription.payment.recorded' end;
    v_payload := pg_catalog.jsonb_build_object('school_id',new.school_id,'subscription_id',new.school_subscription_id,'payment_id',new.id,'amount',new.amount,'currency',new.currency,'payment_date',new.payment_date,'payment_method',new.payment_method,'reference',new.reference,'payment_status',new.status,'financial_scope','dvl_subscription_cash_receipt_requires_status_paid');
    v_occurred_at := new.payment_date::timestamptz;
  else return new;
  end if;
  insert into eschool.dvl_reporting_outbox(event_id,event_type,occurred_at,payload)
  values(tg_table_name||':'||new.id::text||':'||pg_catalog.txid_current()::text,v_event_type,v_occurred_at,v_payload)
  on conflict(event_id) do nothing;
  return new;
end;
$function$;

drop trigger if exists dvl_report_school_created on eschool.schools;
create trigger dvl_report_school_created after insert or update on eschool.schools for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_student_created on eschool.students;
create trigger dvl_report_student_created after insert or update on eschool.students for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_fee_invoice on eschool.fee_invoices;
create trigger dvl_report_fee_invoice after insert or update on eschool.fee_invoices for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_subscription_payment on eschool.subscription_payments;
create trigger dvl_report_subscription_payment after insert or update on eschool.subscription_payments for each row execute function eschool.queue_dvl_reporting_event();
