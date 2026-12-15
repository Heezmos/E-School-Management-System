
create or replace function eschool.persist_term_results(
  p_school_id uuid, p_academic_year_id uuid, p_term_id uuid, p_class_id uuid,
  p_results jsonb, p_report_cards jsonb, p_report_card_subjects jsonb, p_actor_id uuid
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_results integer := 0; v_cards integer := 0; v_subjects integer := 0;
begin
  if exists (
    select 1 from eschool.report_cards rc
    where rc.school_id=p_school_id and rc.academic_year_id=p_academic_year_id
      and rc.term_id=p_term_id and rc.class_id=p_class_id and rc.status in ('approved','published')
  ) then
    raise exception 'Approved or published report cards cannot be regenerated. Use a controlled correction workflow.';
  end if;

  insert into eschool.student_subject_results(
    school_id,student_id,academic_year_id,term_id,class_id,subject_id,
    total_weighted_score,percentage,grade_band_id,status,calculated_at,updated_at
  )
  select p_school_id,r.student_id,p_academic_year_id,p_term_id,p_class_id,r.subject_id,
    r.total_weighted_score,r.percentage,r.grade_band_id,'calculated',now(),now()
  from jsonb_to_recordset(coalesce(p_results,'[]'::jsonb)) as r(
    student_id uuid,subject_id uuid,total_weighted_score numeric,percentage numeric,grade_band_id uuid
  )
  on conflict(school_id,student_id,academic_year_id,term_id,class_id,subject_id)
  do update set total_weighted_score=excluded.total_weighted_score,percentage=excluded.percentage,
    grade_band_id=excluded.grade_band_id,status='calculated',calculated_at=now(),updated_at=now();
  get diagnostics v_results=row_count;

  insert into eschool.report_cards(
    school_id,student_id,academic_year_id,term_id,class_id,overall_percentage,overall_grade,
    class_position,attendance_percentage,status,generated_at,approved_at,approved_by,published_at,updated_at
  )
  select p_school_id,c.student_id,p_academic_year_id,p_term_id,p_class_id,c.overall_percentage,c.overall_grade,
    c.class_position,c.attendance_percentage,'generated',now(),null,null,null,now()
  from jsonb_to_recordset(coalesce(p_report_cards,'[]'::jsonb)) as c(
    student_id uuid,overall_percentage numeric,overall_grade text,class_position integer,attendance_percentage numeric
  )
  on conflict(school_id,student_id,academic_year_id,term_id,class_id)
  do update set overall_percentage=excluded.overall_percentage,overall_grade=excluded.overall_grade,
    class_position=excluded.class_position,attendance_percentage=excluded.attendance_percentage,
    status='generated',generated_at=now(),approved_at=null,approved_by=null,published_at=null,updated_at=now();
  get diagnostics v_cards=row_count;

  delete from eschool.report_card_subjects rcs using eschool.report_cards rc
  where rc.id=rcs.report_card_id and rc.school_id=p_school_id and rc.academic_year_id=p_academic_year_id
    and rc.term_id=p_term_id and rc.class_id=p_class_id and rc.status='generated';

  insert into eschool.report_card_subjects(report_card_id,subject_id,percentage,grade,position)
  select rc.id,s.subject_id,s.percentage,s.grade,s.position
  from jsonb_to_recordset(coalesce(p_report_card_subjects,'[]'::jsonb)) as s(
    student_id uuid,subject_id uuid,percentage numeric,grade text,position integer
  )
  join eschool.report_cards rc on rc.school_id=p_school_id and rc.student_id=s.student_id
    and rc.academic_year_id=p_academic_year_id and rc.term_id=p_term_id
    and rc.class_id=p_class_id and rc.status='generated';
  get diagnostics v_subjects=row_count;

  insert into eschool.audit_logs(school_id,user_id,action,entity_type,entity_id,new_values,metadata)
  values(p_school_id,p_actor_id,'generate_term_results','class',p_class_id::text,
    jsonb_build_object('academic_year_id',p_academic_year_id,'term_id',p_term_id,'students',v_cards),
    jsonb_build_object('student_subject_results',v_results,'report_cards',v_cards,'report_card_subjects',v_subjects));

  return jsonb_build_object('student_subject_results',v_results,'report_cards',v_cards,'report_card_subjects',v_subjects);
end;
$$;
revoke all on function eschool.persist_term_results(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb,uuid) from public,anon,authenticated;
grant execute on function eschool.persist_term_results(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb,uuid) to service_role;
