alter table eschool.assessments
  add column if not exists submitted_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists published_at timestamptz;
create index if not exists assessments_school_status_period_idx
  on eschool.assessments(school_id,status,academic_year_id,term_id,class_id);
