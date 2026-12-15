insert into eschool.platform_settings(setting_key,category,label,value,description,is_public) values
 ('platform_name','general','Platform Name','"E-School"'::jsonb,'Public platform name displayed in the application.',true),
 ('support_email','general','Support Email','""'::jsonb,'Public contact address for platform support; set this to an actively monitored mailbox.',true),
 ('default_country','general','Default Country','"Sierra Leone"'::jsonb,'Default country used for new school onboarding.',true),
 ('school_application_enabled','onboarding','School Applications Enabled','true'::jsonb,'Controls whether the public school application form accepts submissions.',false),
 ('pass_mark','academics','Pass Mark (%)','50'::jsonb,'Reference pass mark used by school performance analytics.',true),
 ('attendance_risk_threshold','academics','Attendance Risk Threshold (%)','75'::jsonb,'Attendance below this percentage is flagged for review.',true)
on conflict(setting_key) do update set
 category=excluded.category,label=excluded.label,value=excluded.value,
 description=excluded.description,is_public=excluded.is_public,updated_at=now();
