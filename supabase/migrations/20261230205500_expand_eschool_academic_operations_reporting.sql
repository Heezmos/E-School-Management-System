create or replace function eschool.queue_dvl_reporting_event()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_event_type text; v_payload jsonb; v_occurred_at timestamptz:=pg_catalog.now();
begin
  if tg_table_name='schools' then
    v_event_type:=case when tg_op='INSERT' then 'school.created' else 'school.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.id,'country',new.country,'city',new.city,'school_status',new.status);
  elsif tg_table_name='students' then
    v_event_type:=case when tg_op='INSERT' then 'student.created' else 'student.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'student_record_id',new.id,'student_status',new.status,'admission_date',new.admission_date);
  elsif tg_table_name='student_enrollments' then
    v_event_type:=case when tg_op='INSERT' then 'student.enrolled' else 'student.enrollment.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'enrollment_id',new.id,'academic_year_id',new.academic_year_id,'class_id',new.class_id,'enrollment_status',new.enrollment_status,'promotion_status',new.promotion_status);
  elsif tg_table_name='fee_invoices' then
    v_event_type:=case when tg_op='INSERT' then 'invoice.issued' else 'invoice.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'invoice_id',new.id,'invoice_number',new.invoice_number,'amount_due',new.amount_due,'currency',new.currency,'invoice_status',new.status,'financial_scope','school_fee_receivable_not_dvl_revenue');
  elsif tg_table_name='fee_payments' then
    v_event_type:='payment.succeeded';
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'payment_id',new.id,'invoice_id',new.invoice_id,'amount',new.amount,'currency',new.currency,'paid_at',new.paid_at,'payment_method',new.payment_method,'financial_scope','school_fee_collection_not_dvl_revenue');
    v_occurred_at:=new.paid_at;
  elsif tg_table_name='school_subscriptions' then
    v_event_type:='subscription.changed';
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'subscription_id',new.id,'subscription_status',new.status,'starts_at',new.starts_at,'ends_at',new.ends_at,'contract_amount',new.amount,'currency',new.currency,'financial_scope','contract_value_not_cash_received');
  elsif tg_table_name='subscription_payments' then
    v_event_type:=case when new.status='refunded' then 'subscription.payment.refunded' else 'subscription.payment.recorded' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'subscription_id',new.school_subscription_id,'payment_id',new.id,'amount',new.amount,'currency',new.currency,'payment_date',new.payment_date,'payment_method',new.payment_method,'reference',new.reference,'payment_status',new.status,'financial_scope','dvl_subscription_cash_receipt_requires_status_paid');
    v_occurred_at:=new.payment_date::timestamptz;
  elsif tg_table_name='class_levels' then
    v_event_type:=case when tg_op='INSERT' then 'class_level.created' else 'class_level.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'class_level_id',new.id,'level_name',new.name,'level_code',new.code,'sequence_number',new.sequence_number,'status',new.status);
  elsif tg_table_name='classes' then
    v_event_type:=case when tg_op='INSERT' then 'class.created' else 'class.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'class_id',new.id,'class_name',new.name,'level',new.level,'capacity',new.capacity,'academic_year_id',new.academic_year_id,'class_level_id',new.class_level_id,'status',new.status);
  elsif tg_table_name='teachers' then
    v_event_type:=case when tg_op='INSERT' then 'teacher.created' else 'teacher.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'teacher_record_id',new.id,'employment_status',new.employment_status,'teacher_status',new.status,'hire_date',new.hire_date,'specialization',new.specialization);
  elsif tg_table_name='attendance_sessions' then
    v_event_type:=case when tg_op='INSERT' then 'attendance.session.created' else 'attendance.session.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'session_id',new.id,'class_id',new.class_id,'attendance_date',new.attendance_date,'status',new.status);
  elsif tg_table_name='assessments' then
    v_event_type:=case when tg_op='INSERT' then 'assessment.created' else 'assessment.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'assessment_id',new.id,'class_id',new.class_id,'subject_id',new.subject_id,'term_id',new.term_id,'assessment_type',new.assessment_type,'assessment_date',new.assessment_date,'status',new.status);
  elsif tg_table_name='school_calendar_events' then
    v_event_type:=case when tg_op='INSERT' then 'calendar_event.created' else 'calendar_event.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'calendar_event_id',new.id,'academic_year_id',new.academic_year_id,'term_id',new.term_id,'class_id',new.class_id,'title',new.title,'event_type',new.event_type,'starts_at',new.starts_at,'ends_at',new.ends_at,'status',new.status);
  elsif tg_table_name='support_tickets' then
    v_event_type:=case when tg_op='INSERT' then 'support_ticket.created' else 'support_ticket.updated' end;
    v_payload:=pg_catalog.jsonb_build_object('school_id',new.school_id,'ticket_id',new.id,'category',new.category,'priority',new.priority,'status',new.status,'resolved_at',new.resolved_at,'closed_at',new.closed_at);
  else return new;
  end if;
  v_occurred_at:=coalesce(nullif(pg_catalog.to_jsonb(new)->>'updated_at','')::timestamptz,nullif(pg_catalog.to_jsonb(new)->>'created_at','')::timestamptz,v_occurred_at);
  insert into eschool.dvl_reporting_outbox(event_id,event_type,occurred_at,payload)
  values(tg_table_name||':'||new.id::text||':'||pg_catalog.txid_current()::text,v_event_type,v_occurred_at,v_payload)
  on conflict(event_id) do nothing;
  return new;
end;
$function$;

drop trigger if exists dvl_report_class_level on eschool.class_levels;
create trigger dvl_report_class_level after insert or update on eschool.class_levels for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_class on eschool.classes;
create trigger dvl_report_class after insert or update on eschool.classes for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_teacher on eschool.teachers;
create trigger dvl_report_teacher after insert or update on eschool.teachers for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_attendance_session on eschool.attendance_sessions;
create trigger dvl_report_attendance_session after insert or update on eschool.attendance_sessions for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_assessment on eschool.assessments;
create trigger dvl_report_assessment after insert or update on eschool.assessments for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_calendar_event on eschool.school_calendar_events;
create trigger dvl_report_calendar_event after insert or update on eschool.school_calendar_events for each row execute function eschool.queue_dvl_reporting_event();
drop trigger if exists dvl_report_support_ticket on eschool.support_tickets;
create trigger dvl_report_support_ticket after insert or update on eschool.support_tickets for each row execute function eschool.queue_dvl_reporting_event();
