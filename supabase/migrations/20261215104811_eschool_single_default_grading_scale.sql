create unique index if not exists grading_scales_one_default_per_school_uidx
on eschool.grading_scales(school_id)
where is_default = true and status = 'active';