-- Recovery data is independent of the original quiz and report marks.
create table private.noor_recovery_questions (
 quiz_id uuid not null references public.noor_weekly_quizzes(id) on delete cascade,
 question_index integer not null check(question_index between 0 and 29),
 concept_id uuid references public.learning_concepts(id),
 disposition text not null default 'revision' check(disposition in ('revision','question_issue')),
 content jsonb,
 approved boolean not null default false,
 period_id uuid references public.teacher_timetable_periods(id) on delete set null,
 revision_date date,
 activity text,
 followup jsonb,
 followup_date date,
 followup_quiz uuid references public.noor_weekly_quizzes(id) on delete set null,
 followup_index integer,
 primary key(quiz_id,question_index)
);
create table private.noor_recovery_practice (
 quiz_id uuid not null,
 question_index integer not null,
 attempt_id uuid not null references public.noor_quiz_attempts(id) on delete cascade,
 content jsonb not null,
 baseline numeric not null,
 assigned_at timestamptz not null default now(),
 score integer,
 answers jsonb,
 primary key(quiz_id,question_index,attempt_id),
 foreign key(quiz_id,question_index) references private.noor_recovery_questions on delete cascade
);
create index noor_recovery_practice_attempt on private.noor_recovery_practice(attempt_id);
create index noor_recovery_period on private.noor_recovery_questions(period_id,revision_date);
alter table private.noor_recovery_questions enable row level security;
alter table private.noor_recovery_practice enable row level security;
revoke all on private.noor_recovery_questions,private.noor_recovery_practice from public,anon,authenticated;

create function private.noor_recovery_scope(q public.noor_weekly_quizzes)
returns boolean language sql stable set search_path='' as $$
 select q.assessment_kind='weekly' and exists (
  select 1 from public.academic_groups g
  where g.id=q.academic_group_id and g.institution_id=q.institution_id and g.is_active
   and (g.parent_group_id is null or exists(select 1 from public.academic_groups parent
    where parent.id=g.parent_group_id and parent.institution_id=g.institution_id and parent.is_active))
 );
$$;

create function private.noor_recovery_teacher(q public.noor_weekly_quizzes)
returns boolean language sql stable set search_path='' as $$
 select private.noor_recovery_scope(q) and q.created_by=auth.uid()
 and q.teacher_membership_id=private.noor_catch_up_membership(q.institution_id,q.academic_group_id,auth.uid(),true);
$$;

create function private.noor_recovery_normalize(value text)
returns text language sql immutable set search_path='' as $$
 select lower(trim(regexp_replace(value,'[[:space:]]+',' ','g')));
$$;

create function private.noor_recovery_evidence(q public.noor_weekly_quizzes, pos integer)
returns table(attempt_id uuid,membership_id uuid,name text,answer text,state text,points numeric,possible numeric)
language sql stable set search_path='' as $$
 select distinct a.id,m.id,coalesce(p.full_name,'Student'),
  case when item.data->>'type' in ('mcq','blank') and response.value ~ '^[0-5]$'
       then coalesce(item.data->'options'->>(response.value::int),response.value) else response.value end,
  case when a.id is null then case when q.quiz_date<(select (now() at time zone timezone)::date from public.institutions where id=q.institution_id) then 'Missed test' else 'Awaiting submission' end
       when a.reviewed_at is null or a.assessment_result_id is null then 'Awaiting result'
       when item.data->>'prompt' is null or item.data->>'marks' is null
         or jsonb_typeof(a.answers) is distinct from 'array' or not (a.answers->pos is not null)
         or (response.value<>'' and score.earned is null) then 'Missing question data'
       when coalesce(response.value,'')='' then 'Blank answer'
       when score.earned < (item.data->>'marks')::numeric then 'Practice suggested'
       else 'Correct' end,
  score.earned,(item.data->>'marks')::numeric
 from public.institution_memberships m
 join public.academic_group_memberships gm on gm.membership_id=m.id and gm.institution_id=q.institution_id
  and gm.status='active' and gm.group_role='student'
 join public.academic_groups g on g.id=gm.group_id and g.institution_id=q.institution_id and g.is_active
 left join public.profiles p on p.id=m.user_id
 left join public.noor_quiz_attempts a on a.quiz_id=q.id and a.institution_id=q.institution_id and a.student_membership_id=m.id
 left join private.noor_quiz_keys k on k.quiz_id=q.id
 cross join lateral (select q.questions->pos as data) item
 cross join lateral (select btrim(a.answers->>pos) as value) response
 cross join lateral (select case
   when a.reviewed_at is null or a.assessment_result_id is null then null
   when item.data->>'type'='short' then
    coalesce(a.short_scores->pos->>'marks',case when jsonb_typeof(a.short_scores->pos)='number' then a.short_scores->>pos end)::numeric
   when k.answer_key->pos->>'answer' is null then null
   when response.value=k.answer_key->pos->>'answer' then (item.data->>'marks')::numeric
   else 0 end as earned) score
 where m.institution_id=q.institution_id and m.status='active' and m.role in ('student','university_student')
 and (g.id=q.academic_group_id or (g.parent_group_id=q.academic_group_id and exists(
  select 1 from public.academic_groups target where target.id=q.academic_group_id
   and target.institution_id=q.institution_id and target.group_type<>'section'
 )))
;
$$;

create function private.noor_recovery_status(score integer, item_count integer, baseline numeric, comparable boolean)
returns text language sql immutable set search_path='' as $$
 select case when score is null then 'Practice assigned'
             when comparable and score::numeric/item_count>baseline then 'Improved in practice'
             when score::numeric/item_count<1 then 'Needs help'
             else 'Practice completed' end;
$$;

create function private.noor_recovery_action(p_school uuid,p_quiz uuid,p_pos integer,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 q public.noor_weekly_quizzes;
 r private.noor_recovery_questions;
 concept uuid;
 class_id uuid;
 value text;
 local_now timestamp;
 next_period record;
 content jsonb;
 entry jsonb;
 target uuid;
 current_attempt uuid;
begin
 select * into q from public.noor_weekly_quizzes where id=p_quiz and institution_id=p_school;
 if not found or not coalesce(private.noor_recovery_teacher(q),false) then
  raise exception 'This weekly test requires its assigned subject teacher' using errcode='42501';
 end if;
 if p_pos is null or p_pos<0 or p_pos>=jsonb_array_length(q.questions) then
  raise exception 'Choose a question from this weekly test';
 end if;
 select coalesce(parent_group_id,id) into class_id from public.academic_groups where id=q.academic_group_id;
 select now() at time zone timezone into local_now from public.institutions where id=p_school;
 if p_action<>'review' then
  insert into private.noor_recovery_questions(quiz_id,question_index) values(q.id,p_pos) on conflict do nothing;
 end if;
 select * into r from private.noor_recovery_questions where quiz_id=q.id and question_index=p_pos for update;
 select m.concept_id into concept from public.assessment_concept_mapping m
 join public.learning_concepts c on c.id=m.concept_id and c.institution_id=p_school
 where m.assessment_id=q.id and m.question_index=p_pos and m.institution_id=p_school
   and c.class_group_id=class_id and lower(btrim(c.subject_name))=lower(btrim(q.subject_name))
   and c.status='approved';
 concept:=coalesce(r.concept_id,concept);

 if p_action='map' then
  value:=btrim(p_data->>'skill');
  if coalesce(length(value),0) not between 2 and 120 then raise exception 'Enter a skill of 2–120 characters'; end if;
  if concept is not null or exists(select 1 from private.noor_recovery_practice where quiz_id=q.id and question_index=p_pos) then
   raise exception 'This question already has a confirmed recovery skill';
  end if;
  select c.id into concept from public.learning_concepts c
   where c.institution_id=p_school and c.class_group_id=class_id and c.status='approved'
    and lower(btrim(c.subject_name))=lower(btrim(q.subject_name))
    and private.noor_recovery_normalize(c.concept_title)=private.noor_recovery_normalize(value)
   order by c.id limit 1;
  if concept is null then
   insert into public.learning_concepts(institution_id,class_group_id,subject_name,concept_title,curriculum_version,status,approved_by)
   values(p_school,class_id,q.subject_name,value,'smart-catch-up','approved',auth.uid())
   on conflict(institution_id,class_group_id,subject_name,curriculum_version,concept_title)
   do update set status='approved',approved_by=auth.uid() returning id into concept;
  end if;
  insert into public.assessment_concept_mapping(institution_id,assessment_id,question_index,concept_id,approved_by)
   values(p_school,q.id,p_pos,concept,auth.uid()) on conflict(assessment_id,question_index) do nothing;
  select m.concept_id into concept from public.assessment_concept_mapping m
   join public.learning_concepts c on c.id=m.concept_id and c.institution_id=p_school
   where m.assessment_id=q.id and m.question_index=p_pos and m.institution_id=p_school
    and c.class_group_id=class_id and c.status='approved' and lower(btrim(c.subject_name))=lower(btrim(q.subject_name));
  if concept is null then raise exception 'Review the existing question mapping in Learning Gap'; end if;
  update private.noor_recovery_questions set concept_id=concept where quiz_id=q.id and question_index=p_pos;
 elsif p_action='disposition' then
  update private.noor_recovery_questions set disposition=p_data->>'decision' where quiz_id=q.id and question_index=p_pos;
 elsif p_action in ('draft','approve') then
  if concept is null then raise exception 'Confirm the skill first'; end if;
  content:=p_data;
  if coalesce(length(btrim(content->>'explanation')),0) not between 1 and 2400
   or coalesce(length(btrim(content->>'example')),0) not between 1 and 2400
   or coalesce(length(btrim(content->>'alternate')),0) not between 1 and 2400
   or jsonb_typeof(content->'explanation') is distinct from 'string'
   or jsonb_typeof(content->'example') is distinct from 'string'
   or jsonb_typeof(content->'alternate') is distinct from 'string'
   or jsonb_typeof(content->'questions') is distinct from 'array' then
   raise exception 'Add an explanation, worked example, another approach and fresh practice';
  end if;
  if jsonb_array_length(content->'questions') not between 2 and 3 then raise exception 'Use 2 or 3 practice questions'; end if;
  for entry in select * from jsonb_array_elements(content->'questions') loop
   if jsonb_typeof(entry->'prompt') is distinct from 'string'
    or jsonb_typeof(entry->'answer') is distinct from 'string'
    or coalesce(length(btrim(entry->>'prompt')),0) not between 1 and 500
    or coalesce(length(btrim(entry->>'answer')),0) not between 1 and 500
    or exists(select 1 from jsonb_array_elements(q.questions) item
      where private.noor_recovery_normalize(item->>'prompt')=private.noor_recovery_normalize(entry->>'prompt')) then
    raise exception 'Use fresh questions with accepted answers';
   end if;
  end loop;
  if (select count(distinct private.noor_recovery_normalize(item->>'prompt')) from jsonb_array_elements(content->'questions') item)
    <>jsonb_array_length(content->'questions') then raise exception 'Use distinct practice questions'; end if;
  update private.noor_recovery_questions set concept_id=concept,
   content=jsonb_build_object('explanation',p_data->'explanation','example',p_data->'example',
    'alternate',p_data->'alternate','questions',p_data->'questions',
    'comparable',coalesce(p_data->'comparable'='true'::jsonb,false)),approved=(p_action='approve')
   where quiz_id=q.id and question_index=p_pos;
 elsif p_action='assign' then
  if not r.approved or r.disposition<>'revision' then raise exception 'Approve practice for this skill first'; end if;
  target:=nullif(p_data->>'membership','')::uuid;
  insert into private.noor_recovery_practice(quiz_id,question_index,attempt_id,content,baseline)
  select q.id,p_pos,e.attempt_id,r.content,e.points/e.possible from private.noor_recovery_evidence(q,p_pos) e
   where e.state='Practice suggested' and (target is null or e.membership_id=target)
  on conflict do nothing;
 elsif p_action='revision' then
  if concept is null or r.disposition<>'revision' then raise exception 'Confirm the skill and revision decision first'; end if;
  value:=btrim(p_data->>'activity');
  if coalesce(length(value),0) not between 1 and 500 then raise exception 'Enter a 5-minute activity'; end if;
  if r.period_id is null then
   select p.id,local_now::date+d.offset_days as on_date,p.period_number into next_period
   from public.teacher_timetable_periods p cross join generate_series(0,35) d(offset_days)
   left join public.noor_daily_period_lessons l on l.period_id=p.id and l.institution_id=p_school
    and l.lesson_date=local_now::date+d.offset_days
   where p.institution_id=p_school and p.academic_group_id=q.academic_group_id and p.teacher_membership_id=q.teacher_membership_id
   and lower(btrim(coalesce(nullif(l.planned_subject_name,''),p.subject_name)))=lower(btrim(q.subject_name))
   and (p.repeats_daily or p.weekday=extract(dow from local_now::date+d.offset_days))
   and local_now::date+d.offset_days+p.start_time>local_now and not coalesce(l.completed,false)
   and not exists(select 1 from public.noor_calendar_day_overrides o
    where o.institution_id=p_school and o.day=local_now::date+d.offset_days and not o.is_working)
   order by on_date,p.start_time,p.id limit 1;
   if not found then raise exception 'No upcoming period for this class, section and subject'; end if;
   update private.noor_recovery_questions set period_id=next_period.id,revision_date=next_period.on_date,activity=value,concept_id=concept
    where quiz_id=q.id and question_index=p_pos;
  else
   update private.noor_recovery_questions set activity=value where quiz_id=q.id and question_index=p_pos;
  end if;
 elsif p_action='remove_revision' then
  update private.noor_recovery_questions set period_id=null,revision_date=null,activity=null
   where quiz_id=q.id and question_index=p_pos;
 elsif p_action='followup' then
  if r.followup_quiz is not null then raise exception 'The follow-up is already published'; end if;
  if concept is null or r.disposition<>'revision' then raise exception 'Confirm a skill for revision first'; end if;
  if coalesce(length(btrim(p_data->>'prompt')),0) not between 1 and 500
   or coalesce(length(btrim(p_data->>'answer')),0) not between 1 and 500
   or exists(select 1 from jsonb_array_elements(q.questions) item
     where private.noor_recovery_normalize(item->>'prompt')=private.noor_recovery_normalize(p_data->>'prompt')) then
    raise exception 'Enter a fresh question and its answer';
  end if;
  if p_data ? 'choices' and (
   jsonb_typeof(p_data->'choices') is distinct from 'array'
   or jsonb_array_length(p_data->'choices') not between 2 and 6
   or exists(select 1 from jsonb_array_elements_text(p_data->'choices') item
    where coalesce(length(btrim(item)),0) not between 1 and 300)
   or (select count(distinct private.noor_recovery_normalize(item))
     from jsonb_array_elements_text(p_data->'choices') item)<>jsonb_array_length(p_data->'choices')
   or not (p_data->'choices' ? btrim(p_data->>'answer'))
  ) then raise exception 'Use 2–6 distinct choices including the expected answer'; end if;
  update private.noor_recovery_questions set followup=p_data,concept_id=concept,
    followup_date=greatest(q.quiz_date+7,local_now::date+(13-extract(dow from local_now)::integer)%7)
   where quiz_id=q.id and question_index=p_pos;
 elsif p_action<>'review' then
  raise exception 'Unknown recovery action';
 end if;

 select * into r from private.noor_recovery_questions where quiz_id=q.id and question_index=p_pos;
 return jsonb_build_object(
  'skill',(select concept_title from public.learning_concepts where id=concept),
  'class_level',(select name from public.academic_groups where id=class_id and institution_id=p_school),
  'question',q.questions->p_pos,
  'key',(select answer_key->p_pos from private.noor_quiz_keys where quiz_id=q.id),
  'decision',coalesce(r.disposition,'revision'),'content',r.content,'approved',r.approved,
  'reusable',(select approved.content from private.noor_recovery_questions approved
    join public.noor_weekly_quizzes source on source.id=approved.quiz_id and source.institution_id=p_school
    where approved.approved and approved.disposition='revision' and approved.concept_id=concept
     and source.academic_group_id=q.academic_group_id and private.noor_recovery_teacher(source)
     and (approved.quiz_id,approved.question_index)<>(q.id,p_pos)
    order by source.quiz_date desc,approved.question_index limit 1),
  'revision_date',r.revision_date,'activity',r.activity,'followup',r.followup,
  'followup_date',r.followup_date,'followup_quiz',r.followup_quiz,
  'students',coalesce((
   select jsonb_agg(jsonb_build_object('id',e.membership_id,'name',e.name,'answer',e.answer,'state',e.state,
    'points',e.points,'possible',e.possible,'status',private.noor_recovery_status(pr.score,jsonb_array_length(pr.content->'questions'),pr.baseline,coalesce(pr.content->'comparable'='true'::jsonb,false)),
    'practice_score',pr.score,'practice_total',jsonb_array_length(pr.content->'questions'),
    'after',case when after_e.state in ('Practice suggested','Correct') then after_e.points end,
    'after_total',after_e.possible,'after_answer',case when after_e.state in ('Practice suggested','Correct') then after_e.answer end)
    - (case when pr.attempt_id is null then 'status' else '' end) order by e.name,e.membership_id)
   from private.noor_recovery_evidence(q,p_pos) e
   left join private.noor_recovery_practice pr on pr.quiz_id=q.id and pr.question_index=p_pos and pr.attempt_id=e.attempt_id
   left join public.noor_weekly_quizzes next_q on next_q.id=r.followup_quiz and next_q.institution_id=p_school
    and next_q.teacher_membership_id=q.teacher_membership_id and next_q.academic_group_id=q.academic_group_id
   left join lateral private.noor_recovery_evidence(next_q,r.followup_index) after_e on after_e.membership_id=e.membership_id
  ),'[]'::jsonb)
 );
end;
$$;

create function private.noor_recovery_student(p_school uuid,p_quiz uuid,p_pos integer,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 q public.noor_weekly_quizzes;
 a public.noor_quiz_attempts;
 r private.noor_recovery_questions;
 submitted_practice private.noor_recovery_practice;
 evidence_row record;
 n integer;
 actor uuid;
begin
 select m.id into actor from public.institution_memberships m
 join public.institutions i on i.id=m.institution_id and i.status='active'
 where m.institution_id=p_school and m.user_id=auth.uid() and m.status='active'
  and m.role in ('student','university_student');
 if actor is null then raise exception 'Student access required' using errcode='42501'; end if;
 select * into q from public.noor_weekly_quizzes where id=p_quiz and institution_id=p_school;
 if not found or not coalesce(private.noor_recovery_scope(q),false)
  or not private.noor_quiz_group_access(p_school,q.academic_group_id,false) then
  raise exception 'Weekly test is outside your class' using errcode='42501';
 end if;
 select * into a from public.noor_quiz_attempts where quiz_id=q.id and institution_id=p_school and student_membership_id=actor;
 if a.id is null then
  return jsonb_build_object('state',case when q.quiz_date<(select (now() at time zone timezone)::date
   from public.institutions where id=p_school) then 'Missed test' else 'Awaiting submission' end,'skills','[]'::jsonb);
 end if;
 if a.assessment_result_id is null or a.reviewed_at is null then
  return jsonb_build_object('state','Awaiting result','skills','[]'::jsonb);
 end if;

 if p_answers is not null then
  select * into r from private.noor_recovery_questions where quiz_id=q.id and question_index=p_pos for update;
  select * into evidence_row from private.noor_recovery_evidence(q,p_pos) where membership_id=actor;
  if evidence_row.state is distinct from 'Practice suggested' or r.disposition is distinct from 'revision' then
   raise exception 'Practice is unavailable' using errcode='42501';
  end if;
  if r.approved then
   insert into private.noor_recovery_practice(quiz_id,question_index,attempt_id,content,baseline)
    values(q.id,p_pos,a.id,r.content,evidence_row.points/evidence_row.possible) on conflict do nothing;
  end if;
  select * into submitted_practice from private.noor_recovery_practice
   where quiz_id=q.id and question_index=p_pos and attempt_id=a.id for update;
  if not found then raise exception 'Practice needs teacher approval'; end if;
  n:=jsonb_array_length(submitted_practice.content->'questions');
  if jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'Complete every practice answer'; end if;
  if jsonb_array_length(p_answers)<>n or exists(
   select 1 from jsonb_array_elements(p_answers) val
   where jsonb_typeof(val)<>'string' or length(btrim(val#>>'{}')) not between 1 and 500
  ) then raise exception 'Complete every practice answer'; end if;
  update private.noor_recovery_practice set answers=p_answers,score=(
   select count(*) from generate_series(0,n-1) i
   where private.noor_recovery_normalize(p_answers->>i)
     =private.noor_recovery_normalize(submitted_practice.content->'questions'->i->>'answer')
  ) where quiz_id=q.id and question_index=p_pos and attempt_id=a.id and score is null;
 end if;

 return jsonb_build_object('state',case when jsonb_array_length(q.questions)=0 then 'Missing question data' else 'Result available' end,
 'marks',a.final_marks,'max_marks',q.max_marks,'skills',coalesce((
  select jsonb_agg(jsonb_build_object('index',pos,'skill',c.concept_title,'state',e.state,
   'status',case when pr.attempt_id is not null then private.noor_recovery_status(pr.score,jsonb_array_length(pr.content->'questions'),pr.baseline,coalesce(pr.content->'comparable'='true'::jsonb,false)) end,
   'score',pr.score,'total',jsonb_array_length(content.data->'questions'),
   'explanation',content.data->>'explanation','example',content.data->>'example','alternate',content.data->>'alternate',
   'questions',(select jsonb_agg(item->>'prompt' order by ord)
       from jsonb_array_elements(content.data->'questions') with ordinality prompts(item,ord))
  ) order by (content.data is not null) desc,e.points/nullif(e.possible,0) nulls last,pos)
  from generate_series(0,jsonb_array_length(q.questions)-1) pos
  cross join lateral private.noor_recovery_evidence(q,pos) e
  left join private.noor_recovery_questions cfg on cfg.quiz_id=q.id and cfg.question_index=pos
  left join public.assessment_concept_mapping mapped on mapped.assessment_id=q.id and mapped.question_index=pos
   and mapped.institution_id=p_school
  left join public.learning_concepts c on c.id=coalesce(cfg.concept_id,mapped.concept_id)
   and c.institution_id=p_school and c.status='approved'
  left join private.noor_recovery_practice pr on pr.quiz_id=q.id and pr.question_index=pos and pr.attempt_id=a.id
  cross join lateral (select coalesce(pr.content,case when cfg.approved then cfg.content end) as data) content
  where e.membership_id=actor and e.state in ('Practice suggested','Blank answer','Missing question data')
   and coalesce(cfg.disposition,'revision')='revision'
 ),'[]'::jsonb));
end;
$$;

create function private.noor_recovery_revisions(p_school uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('quiz',q.id,'index',r.question_index,'period',p.id,
  'date',r.revision_date,'number',p.period_number,'skill',c.concept_title,'activity',r.activity,
  'subject',q.subject_name,'group',g.name) order by r.revision_date,p.start_time),'[]'::jsonb)
 from private.noor_recovery_questions r
 join public.noor_weekly_quizzes q on q.id=r.quiz_id and q.institution_id=p_school
 join public.academic_groups g on g.id=q.academic_group_id and g.institution_id=p_school
 join public.learning_concepts c on c.id=r.concept_id and c.institution_id=p_school
 join public.teacher_timetable_periods p on p.id=r.period_id and p.institution_id=p_school
  and p.teacher_membership_id=q.teacher_membership_id and p.academic_group_id=q.academic_group_id
 join public.institutions i on i.id=p_school
 left join public.noor_daily_period_lessons l on l.period_id=p.id and l.institution_id=p_school and l.lesson_date=r.revision_date
 where private.noor_recovery_teacher(q) and r.revision_date>=(now() at time zone i.timezone)::date
  and (p.repeats_daily or p.weekday=extract(dow from r.revision_date))
  and lower(btrim(coalesce(nullif(l.planned_subject_name,''),p.subject_name)))=lower(btrim(q.subject_name))
  and r.disposition='revision';
$$;

create function private.noor_recovery_followups(p_school uuid,p_group uuid,p_subject text,p_date date)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('quiz',q.id,'index',r.question_index,
  'prompt',r.followup->>'prompt','answer',r.followup->>'answer','choices',r.followup->'choices','skill',c.concept_title)
  order by q.id,r.question_index),'[]'::jsonb)
 from private.noor_recovery_questions r
 join public.noor_weekly_quizzes q on q.id=r.quiz_id and q.institution_id=p_school
 join public.learning_concepts c on c.id=r.concept_id and c.institution_id=p_school
 where private.noor_recovery_teacher(q) and q.academic_group_id=p_group
  and lower(btrim(q.subject_name))=lower(btrim(p_subject)) and r.followup_date=p_date
  and r.followup is not null and r.followup_quiz is null and r.disposition='revision';
$$;

create function private.noor_recovery_publish(p_school uuid,p_group uuid,p_title text,p_subject text,
 p_date date,p_questions jsonb,p_keys jsonb,p_settings jsonb,p_report jsonb,p_links jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 saved uuid;
 q public.noor_weekly_quizzes;
 r private.noor_recovery_questions;
 link jsonb;
 pos integer;
begin
 if p_settings->>'kind' is distinct from 'weekly' or jsonb_typeof(p_links) is distinct from 'array'
  or jsonb_array_length(p_links) not between 1 and 30 then raise exception 'Use a weekly test draft'; end if;
 saved:=private.noor_publish_test(p_school,p_group,p_title,p_subject,p_date,p_questions,p_keys,p_settings,p_report);
 for link in select * from jsonb_array_elements(p_links) order by value->>'quiz',(value->>'index')::int loop
  select * into q from public.noor_weekly_quizzes where id=(link->>'quiz')::uuid
   and institution_id=p_school and academic_group_id=p_group and lower(btrim(subject_name))=lower(btrim(p_subject));
  if not found or not coalesce(private.noor_recovery_teacher(q),false) then
   raise exception 'Follow-up is outside this class or subject' using errcode='42501';
  end if;
  select * into r from private.noor_recovery_questions where quiz_id=q.id and question_index=(link->>'index')::int for update;
  pos:=(link->>'position')::int;
  if not found or r.followup is null or r.followup_quiz is not null or r.followup_date<>p_date
   or r.disposition<>'revision' or pos is null or pos<0 or pos>=jsonb_array_length(p_questions)
   or btrim(p_questions->pos->>'prompt') is distinct from btrim(r.followup->>'prompt')
   or (case when r.followup ? 'choices' then
      (p_questions->pos->'options') is distinct from r.followup->'choices'
      or p_questions->pos->'options'->>((p_keys->pos->>'answer')::int) is distinct from btrim(r.followup->>'answer')
     else p_questions->pos->>'type' is distinct from 'short'
      or btrim(p_keys->pos->>'answer') is distinct from btrim(r.followup->>'answer') end) then
   raise exception 'The follow-up changed. Reopen the draft and review the saved question.';
  end if;
  insert into public.assessment_concept_mapping(institution_id,assessment_id,question_index,concept_id,approved_by)
   values(p_school,saved,pos,r.concept_id,auth.uid());
  update private.noor_recovery_questions set followup_quiz=saved,followup_index=pos
   where quiz_id=q.id and question_index=r.question_index;
 end loop;
 return saved;
end;
$$;

create function public.noor_recovery_action(p_school uuid,p_quiz uuid,p_pos integer,p_action text,p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select private.noor_recovery_action(p_school,p_quiz,p_pos,p_action,p_data);
$$;
create function public.noor_recovery_student(p_school uuid,p_quiz uuid,p_pos integer default null,p_answers jsonb default null)
returns jsonb language sql security invoker set search_path='' as $$
 select private.noor_recovery_student(p_school,p_quiz,p_pos,p_answers);
$$;
create function public.noor_recovery_revisions(p_school uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select private.noor_recovery_revisions(p_school);
$$;
create function public.noor_recovery_followups(p_school uuid,p_group uuid,p_subject text,p_date date)
returns jsonb language sql security invoker set search_path='' as $$
 select private.noor_recovery_followups(p_school,p_group,p_subject,p_date);
$$;
create function public.noor_recovery_publish(p_school uuid,p_group uuid,p_title text,p_subject text,p_date date,
 p_questions jsonb,p_keys jsonb,p_settings jsonb,p_report jsonb,p_links jsonb)
returns uuid language sql security invoker set search_path='' as $$
 select private.noor_recovery_publish(p_school,p_group,p_title,p_subject,p_date,p_questions,p_keys,p_settings,p_report,p_links);
$$;

revoke all on function private.noor_recovery_scope(public.noor_weekly_quizzes),
 private.noor_recovery_teacher(public.noor_weekly_quizzes),private.noor_recovery_normalize(text),
 private.noor_recovery_evidence(public.noor_weekly_quizzes,integer),private.noor_recovery_status(integer,integer,numeric,boolean),
 private.noor_recovery_action(uuid,uuid,integer,text,jsonb),public.noor_recovery_action(uuid,uuid,integer,text,jsonb),
 private.noor_recovery_student(uuid,uuid,integer,jsonb),public.noor_recovery_student(uuid,uuid,integer,jsonb),
 private.noor_recovery_revisions(uuid),public.noor_recovery_revisions(uuid),
 private.noor_recovery_followups(uuid,uuid,text,date),public.noor_recovery_followups(uuid,uuid,text,date),
 private.noor_recovery_publish(uuid,uuid,text,text,date,jsonb,jsonb,jsonb,jsonb,jsonb),
 public.noor_recovery_publish(uuid,uuid,text,text,date,jsonb,jsonb,jsonb,jsonb,jsonb)
 from public,anon,authenticated;
grant execute on function private.noor_recovery_action(uuid,uuid,integer,text,jsonb),public.noor_recovery_action(uuid,uuid,integer,text,jsonb),
 private.noor_recovery_student(uuid,uuid,integer,jsonb),public.noor_recovery_student(uuid,uuid,integer,jsonb),
 private.noor_recovery_revisions(uuid),public.noor_recovery_revisions(uuid),
 private.noor_recovery_followups(uuid,uuid,text,date),public.noor_recovery_followups(uuid,uuid,text,date),
 private.noor_recovery_publish(uuid,uuid,text,text,date,jsonb,jsonb,jsonb,jsonb,jsonb),
 public.noor_recovery_publish(uuid,uuid,text,text,date,jsonb,jsonb,jsonb,jsonb,jsonb)
 to authenticated;
