-- Seed the E-School catalogue with useful, verified links to established
-- educational collections. These are catalogue records only: no third-party
-- books or files are copied into E-School storage.
do $$
declare
  v_creator uuid;
begin
  select user_id into v_creator
  from eschool.user_school_roles
  where role = 'super_admin' and school_id is null and is_active = true
  order by user_id
  limit 1;

  if v_creator is null then
    select id into v_creator from auth.users order by created_at limit 1;
  end if;

  if v_creator is not null then
    insert into eschool.library_resources
      (school_id,title,subject,abstract,resource_type,authors,publisher,language,
       country_focus,level,tags,rights_status,access_level,is_open_access,status,
       external_url,created_by)
    select null,v.title,v.subject,v.abstract,v.resource_type,'{}'::text[],v.publisher,
           'English',v.country_focus,v.level,v.tags,'metadata_only','metadata_only',
           false,'published',v.url,v_creator
    from (values
      ('OpenStax Mathematics Textbooks','Mathematics','A curated gateway to free, peer-reviewed mathematics textbooks, including algebra, trigonometry, calculus, statistics and precalculus. Open the official collection to choose an individual title and its available reading formats.','ebook','OpenStax','International','Secondary, college and university',array['mathematics','algebra','calculus','statistics'],'https://openstax.org/new-subjects/math-books'),
      ('OpenStax Science Textbooks','Science','Free, peer-reviewed science textbooks covering biology, chemistry, physics, astronomy, anatomy and related disciplines. The official collection provides individual book pages and available online and PDF formats.','ebook','OpenStax','International','Secondary, college and university',array['science','biology','chemistry','physics'],'https://openstax.org/new-subjects/science-books'),
      ('OpenStax Business and Social Science','Business and Social Science','A starting point for openly licensed textbooks in business, economics, accounting, psychology and social sciences. Browse the official subject catalogue for current titles and formats.','ebook','OpenStax','International','College and university',array['business','economics','accounting','social science'],'https://openstax.org/higher-education'),
      ('OpenStax Computer Science Collection','Computer Science','Explore free, openly licensed learning texts and related material for computing and technology study through the official OpenStax subject catalogue.','course_material','OpenStax','International','Secondary and university',array['computer science','technology','programming'],'https://openstax.org/subjects/computer-science'),
      ('OpenStax High School Learning Collection','General Studies','A collection of peer-reviewed, openly licensed high-school textbooks and curriculum resources designed to support teaching and independent study.','course_material','OpenStax','International','Secondary',array['high school','curriculum','textbooks'],'https://openstax.org/k12'),
      ('MIT OpenCourseWare','University Course Materials','Free and openly shared course materials from MIT departments and degree programmes. Courses may include syllabi, lecture notes, readings, assignments, examinations and video lectures. No enrolment is required; materials do not award academic credit or certificates.','course_material','Massachusetts Institute of Technology','International','University and independent study',array['engineering','science','mathematics','management','humanities'],'https://ocw.mit.edu/'),
      ('PhET Interactive Science Simulations','Science and Mathematics','Interactive, research-based simulations for exploring physics, chemistry, biology, earth science and mathematics. Useful for visual demonstrations, classroom activities and independent experimentation.','course_material','University of Colorado Boulder','International','Primary, secondary and university',array['interactive simulations','physics','chemistry','biology','mathematics'],'https://phet.colorado.edu/en/simulations/browse'),
      ('Khan Academy Learning Library','General Studies','Free lessons and practice across mathematics, science, computing, economics, arts and humanities. Learners can follow structured topic pathways and practise concepts at their own pace.','course_material','Khan Academy','International','Primary, secondary and independent study',array['mathematics','science','computing','economics','humanities'],'https://www.khanacademy.org/'),
      ('Project Gutenberg Public-Domain Books','Literature and Humanities','A large catalogue of freely accessible public-domain ebooks. Browse classic literature, history, philosophy and reference works; check each title page for its copyright and permitted-use notice in your jurisdiction.','ebook','Project Gutenberg','International','Secondary and university',array['literature','history','public domain','humanities'],'https://www.gutenberg.org/'),
      ('MIT Open Learning: Course and Programme Finder','Technology and Professional Learning','Discover MIT online learning opportunities and open course materials. Review each programme page carefully because free study materials and paid certificate programmes have different terms.','course_material','MIT Open Learning','International','University and professional',array['technology','professional development','online learning'],'https://openlearning.mit.edu/courses-programs')
    ) as v(title,subject,abstract,resource_type,publisher,country_focus,level,tags,url)
    where not exists (
      select 1 from eschool.library_resources r
      where r.school_id is null and r.title = v.title
    );
  end if;
end $$;
