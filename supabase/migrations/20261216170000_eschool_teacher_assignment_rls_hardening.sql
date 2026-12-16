-- Restrict teacher writes to the classes and assessments actually assigned to them.
-- Admin policies remain unchanged. This is additive policy hardening only.
-- Apply only after review against the dedicated E-School deployment.

-- Assessments: a teacher may create/update only their own assessment in a class
-- for which they hold an active assignment.
drop policy if exists "teachers create assessments" on eschool.assessments;
create policy "teachers create assigned assessments"
on eschool.assessments
for insert to authenticated
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or (
    teacher_id is not null
    and exists (
      select 1 from eschool.teachers t
      where t.id = assessments.teacher_id
        and t.school_id = assessments.school_id
        and t.profile_id = (select auth.uid())
        and t.status = 'active'
    )
    and eschool.teacher_has_class_access(school_id, class_id)
  )
);

drop policy if exists "teachers update assessments" on eschool.assessments;
create policy "teachers update assigned assessments"
on eschool.assessments
for update to authenticated
using (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or (
    teacher_id is not null
    and exists (
      select 1 from eschool.teachers t
      where t.id = assessments.teacher_id
        and t.school_id = assessments.school_id
        and t.profile_id = (select auth.uid())
        and t.status = 'active'
    )
    and eschool.teacher_has_class_access(school_id, class_id)
  )
)
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or (
    teacher_id is not null
    and exists (
      select 1 from eschool.teachers t
      where t.id = assessments.teacher_id
        and t.school_id = assessments.school_id
        and t.profile_id = (select auth.uid())
        and t.status = 'active'
    )
    and eschool.teacher_has_class_access(school_id, class_id)
  )
);

-- Assessment scores: teachers can read/enter/update scores only for assessments
-- assigned to their own active teacher profile.
drop policy if exists "assessment_scores_staff_read" on eschool.assessment_scores;
create policy "assessment_scores_admin_and_assigned_teacher_read"
on eschool.assessment_scores
for select to authenticated
using (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1
    from eschool.assessments a
    join eschool.teachers t
      on t.id = a.teacher_id
     and t.school_id = a.school_id
    where a.id = assessment_scores.assessment_id
      and a.school_id = assessment_scores.school_id
      and t.profile_id = (select auth.uid())
      and t.status = 'active'
      and eschool.teacher_has_class_access(a.school_id, a.class_id)
  )
);

drop policy if exists "teachers enter scores" on eschool.assessment_scores;
create policy "teachers enter assigned assessment scores"
on eschool.assessment_scores
for insert to authenticated
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1
    from eschool.assessments a
    join eschool.teachers t
      on t.id = a.teacher_id
     and t.school_id = a.school_id
    where a.id = assessment_scores.assessment_id
      and a.school_id = assessment_scores.school_id
      and t.profile_id = (select auth.uid())
      and t.status = 'active'
      and eschool.teacher_has_class_access(a.school_id, a.class_id)
  )
);

drop policy if exists "teachers update scores" on eschool.assessment_scores;
create policy "teachers update assigned assessment scores"
on eschool.assessment_scores
for update to authenticated
using (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1
    from eschool.assessments a
    join eschool.teachers t
      on t.id = a.teacher_id
     and t.school_id = a.school_id
    where a.id = assessment_scores.assessment_id
      and a.school_id = assessment_scores.school_id
      and t.profile_id = (select auth.uid())
      and t.status = 'active'
      and eschool.teacher_has_class_access(a.school_id, a.class_id)
  )
)
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1
    from eschool.assessments a
    join eschool.teachers t
      on t.id = a.teacher_id
     and t.school_id = a.school_id
    where a.id = assessment_scores.assessment_id
      and a.school_id = assessment_scores.school_id
      and t.profile_id = (select auth.uid())
      and t.status = 'active'
      and eschool.teacher_has_class_access(a.school_id, a.class_id)
  )
);

-- Legacy score workflow: keep teacher reads scoped to their own assessments,
-- and apply the same ownership/assignment test to writes.
drop policy if exists "student_scores_teacher_insert" on eschool.student_scores;
create policy "student_scores_teacher_insert_assigned"
on eschool.student_scores
for insert to authenticated
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1
    from eschool.assessments a
    join eschool.teachers t
      on t.id = a.teacher_id
     and t.school_id = a.school_id
    where a.id = student_scores.assessment_id
      and a.school_id = student_scores.school_id
      and t.profile_id = (select auth.uid())
      and t.status = 'active'
      and eschool.teacher_has_class_access(a.school_id, a.class_id)
  )
);

drop policy if exists "student_scores_teacher_update" on eschool.student_scores;
create policy "student_scores_teacher_update_assigned"
on eschool.student_scores
for update to authenticated
using (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1
    from eschool.assessments a
    join eschool.teachers t
      on t.id = a.teacher_id
     and t.school_id = a.school_id
    where a.id = student_scores.assessment_id
      and a.school_id = student_scores.school_id
      and t.profile_id = (select auth.uid())
      and t.status = 'active'
      and eschool.teacher_has_class_access(a.school_id, a.class_id)
  )
)
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1
    from eschool.assessments a
    join eschool.teachers t
      on t.id = a.teacher_id
     and t.school_id = a.school_id
    where a.id = student_scores.assessment_id
      and a.school_id = student_scores.school_id
      and t.profile_id = (select auth.uid())
      and t.status = 'active'
      and eschool.teacher_has_class_access(a.school_id, a.class_id)
  )
);

-- Attendance sessions are limited to classes assigned to the current teacher.
drop policy if exists "teachers record attendance sessions" on eschool.attendance_sessions;
create policy "teachers record assigned attendance sessions"
on eschool.attendance_sessions
for insert to authenticated
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or eschool.teacher_has_class_access(school_id, class_id)
);

drop policy if exists "teachers update attendance sessions" on eschool.attendance_sessions;
create policy "teachers update assigned attendance sessions"
on eschool.attendance_sessions
for update to authenticated
using (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or eschool.teacher_has_class_access(school_id, class_id)
)
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or eschool.teacher_has_class_access(school_id, class_id)
);

-- Attendance records inherit the class scope from their parent session.
drop policy if exists "teachers record attendance" on eschool.attendance_records;
create policy "teachers record assigned attendance"
on eschool.attendance_records
for insert to authenticated
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1 from eschool.attendance_sessions s
    where s.id = coalesce(attendance_records.session_id, attendance_records.attendance_session_id)
      and s.school_id = attendance_records.school_id
      and eschool.teacher_has_class_access(s.school_id, s.class_id)
  )
);

drop policy if exists "teachers update attendance" on eschool.attendance_records;
create policy "teachers update assigned attendance"
on eschool.attendance_records
for update to authenticated
using (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1 from eschool.attendance_sessions s
    where s.id = coalesce(attendance_records.session_id, attendance_records.attendance_session_id)
      and s.school_id = attendance_records.school_id
      and eschool.teacher_has_class_access(s.school_id, s.class_id)
  )
)
with check (
  eschool.has_school_role(school_id, array['super_admin','school_admin'])
  or exists (
    select 1 from eschool.attendance_sessions s
    where s.id = coalesce(attendance_records.session_id, attendance_records.attendance_session_id)
      and s.school_id = attendance_records.school_id
      and eschool.teacher_has_class_access(s.school_id, s.class_id)
  )
);
