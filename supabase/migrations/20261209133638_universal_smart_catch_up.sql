-- Keep the existing batch IDs, progress and answer keys. New batches are
-- keyed by source question, independently of how the teacher names the skill.
alter table private.noor_catch_up_batches
 drop constraint noor_catch_up_batches_concept_check,
 add constraint noor_catch_up_batches_concept_check check (
  concept in ('subtraction_borrowing','addition_carrying') or concept = 'question:' || question_index::text
 ),
 add column skill_label text,
 add column confirmed_misconception text;

create or replace function private.noor_catch_up_quiz_scope(p_quiz public.noor_weekly_quizzes)
returns boolean language sql stable security invoker set search_path='' as $$
 select (p_quiz).assessment_kind='weekly' and (p_quiz).approved_at is not null
 and exists (
  select 1 from public.academic_groups g
  join public.academic_groups c on c.id=case when g.group_type='section' then g.parent_group_id else g.id end
   and c.institution_id=g.institution_id and c.group_type='class' and c.is_active
  where g.id=(p_quiz).academic_group_id and g.institution_id=(p_quiz).institution_id
   and g.is_active and g.group_type in ('class','section')
 );
$$;

create function private.noor_catch_up_teacher_scope(q public.noor_weekly_quizzes)
returns boolean language sql stable security invoker set search_path='' as $$
 select private.noor_catch_up_quiz_scope(q) and exists (
  select 1 from public.academic_groups g
  left join public.noor_group_report_settings section on section.institution_id=g.institution_id and section.academic_group_id=g.id
  left join public.noor_group_report_settings parent on parent.institution_id=g.institution_id and parent.academic_group_id=g.parent_group_id
  left join public.noor_report_settings school on school.institution_id=g.institution_id
  cross join lateral (
   select coalesce(nullif(section.subject_names,'{}'),nullif(parent.subject_names,'{}'),nullif(school.subject_names,'{}')) as names
  ) configured
  where g.id=q.academic_group_id and g.institution_id=q.institution_id
   and (configured.names is null or exists (
    select 1 from unnest(configured.names) name where lower(btrim(name))=lower(btrim(q.subject_name))
   ))
   and exists (
    select 1 from public.teacher_timetable_periods t
    where t.institution_id=q.institution_id and t.academic_group_id in (g.id,g.parent_group_id)
     and lower(btrim(t.subject_name))=lower(btrim(q.subject_name))
     and t.teacher_membership_id=private.noor_catch_up_membership(q.institution_id,g.id,auth.uid(),true)
   )
 );
$$;

-- Only finalized attempts supply evidence. A class-wide paper may have
-- students from its active sections; section papers use that section only.
create function private.noor_catch_up_evidence(q public.noor_weekly_quizzes,p_question integer)
returns table(attempt_id uuid,student_name text,answer text,marks numeric,status text)
language sql stable security invoker set search_path='' as $$
 select a.id,coalesce(p.full_name,'Student'),
  case when a.reviewed_at is not null and e.status in ('practice','correct') then r.answer end,
  case when a.reviewed_at is not null and e.status in ('practice','correct') then v.marks end,
  e.status
 from public.institution_memberships m
 left join public.profiles p on p.id=m.user_id
 left join public.noor_quiz_attempts a on a.quiz_id=q.id and a.institution_id=q.institution_id
  and a.student_membership_id=m.id and a.submitted_at is not null
 left join private.noor_quiz_keys k on k.quiz_id=q.id
 cross join lateral (
  select btrim(a.answers->>p_question) as answer,q.questions->p_question as question,
   coalesce(a.short_scores->p_question->>'marks',a.short_scores->>p_question) as written_marks
 ) r
 cross join lateral (
  select case
   when r.question->>'type'='short' and r.written_marks ~ '^[0-9]+(\.[0-9]+)?$'
    then r.written_marks::numeric
   when r.question->>'type' in ('mcq','blank') and k.answer_key->p_question->>'answer' is not null
    and jsonb_typeof(r.question->'options')='array'
    and case when r.answer ~ '^[0-5]$' then r.question->'options'->(r.answer::integer) is not null else false end
    then case when r.answer=k.answer_key->p_question->>'answer' then (r.question->>'marks')::numeric else 0 end
  end as marks
 ) v
 cross join lateral (select case
  when a.id is null then 'missed'
  when a.reviewed_at is null then 'unreleased'
  when jsonb_typeof(a.answers->p_question) is distinct from 'string' or r.question->>'prompt' is null then 'missing'
  when r.answer='' then 'blank'
  when v.marks is null then 'missing'
  when v.marks<(r.question->>'marks')::numeric then 'practice'
  else 'correct'
 end as status) e
 where m.institution_id=q.institution_id and m.status='active' and m.role in ('student','university_student')
  and exists (
   select 1 from public.academic_group_memberships gm
   join public.academic_groups g on g.id=gm.group_id and g.institution_id=gm.institution_id and g.is_active
   where gm.institution_id=m.institution_id and gm.membership_id=m.id and gm.status='active' and gm.group_role='student'
    and (g.id=q.academic_group_id or (g.group_type='section' and g.parent_group_id=q.academic_group_id))
  );
$$;

create function private.noor_catch_up_released(q public.noor_weekly_quizzes)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists (
  select 1 from public.institutions i
  where i.id=q.institution_id and i.status='active' and (now() at time zone i.timezone)::date>q.quiz_date
 ) and exists (
  select 1 from public.noor_quiz_attempts a
  where a.quiz_id=q.id and a.institution_id=q.institution_id and a.submitted_at is not null and a.reviewed_at is not null
 );
$$;

-- Historical author access is read-only and still needs the exact group.
create function private.noor_catch_up_legacy_scope(q public.noor_weekly_quizzes)
returns boolean language sql stable security invoker set search_path='' as $$
 select q.created_by=auth.uid() and private.noor_catch_up_membership(q.institution_id,q.academic_group_id,auth.uid(),true) is not null;
$$;

create function private.noor_catch_up_tests(p_institution uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(test) order by test.quiz_date desc,test.id),'[]'::jsonb)
 from (
  select q.id,q.title,q.academic_group_id,q.quiz_date,q.subject_name,q.questions,q.max_marks,
   private.noor_catch_up_teacher_scope(q) and private.noor_catch_up_released(q) as can_assign,
   coalesce((
    select jsonb_agg(jsonb_build_object('id',b.id,'question',b.question_index,'skill',
     case b.concept when 'addition_carrying' then 'Addition with carrying' else 'Subtraction with borrowing' end))
    from private.noor_catch_up_batches b where b.quiz_id=q.id and b.skill_label is null
   ),'[]'::jsonb) as legacy_batches
  from public.noor_weekly_quizzes q
  where q.institution_id=p_institution and (
   (private.noor_catch_up_teacher_scope(q) and private.noor_catch_up_released(q))
   or (private.noor_catch_up_legacy_scope(q) and exists (
    select 1 from private.noor_catch_up_batches b where b.quiz_id=q.id and b.skill_label is null
   ))
  )
  order by q.quiz_date desc,q.id limit 150
 ) test;
$$;

create function private.noor_catch_up_open_evidence(q public.noor_weekly_quizzes,p_question integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',e.attempt_id,'name',e.student_name,'answer',e.answer,
  'marks',e.marks,'status',e.status) order by e.student_name),'[]'::jsonb)
 from private.noor_catch_up_evidence(q,p_question) e
 where e.status<>'correct' and not exists (
  select 1 from private.noor_catch_up_assignments a
  join private.noor_catch_up_batches b on b.id=a.batch_id
  where a.source_attempt_id=e.attempt_id and b.quiz_id=q.id and b.question_index=p_question
 );
$$;

create function private.noor_catch_up_review(
 p_institution uuid,p_quiz uuid,p_question integer,p_legacy uuid,
 p_skill text,p_misconception text,p_target integer,p_practice jsonb,p_followup jsonb,p_students uuid[]
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 q public.noor_weekly_quizzes;
 batch private.noor_catch_up_batches;
 question jsonb;
 skill text;
begin
 select * into q from public.noor_weekly_quizzes where id=p_quiz and institution_id=p_institution;
 if not found then raise exception 'Assigned weekly test required' using errcode='42501'; end if;

 if p_legacy is not null then
  if p_target is not null or not coalesce(private.noor_catch_up_legacy_scope(q) or private.noor_catch_up_teacher_scope(q),false)
   then raise exception 'Assigned weekly test required' using errcode='42501'; end if;
  select * into batch from private.noor_catch_up_batches where id=p_legacy and quiz_id=q.id and skill_label is null;
  if not found then raise exception 'Catch-up assignment unavailable' using errcode='42501'; end if;
 else
  if not coalesce(private.noor_catch_up_teacher_scope(q) and private.noor_catch_up_released(q),false)
   then raise exception 'Assigned weekly test with released results required' using errcode='42501'; end if;
  if p_question is null or p_question<0 or p_question>=jsonb_array_length(q.questions)
   then raise exception 'Choose the original test question'; end if;

  if p_target is not null or p_students is not null then
   perform pg_advisory_xact_lock(hashtextextended(q.id::text||':'||p_question::text,187));
  end if;
  select * into batch from private.noor_catch_up_batches where quiz_id=q.id and concept='question:'||p_question::text;
  if batch.id is null and p_target is not null then
   skill=btrim(p_skill);
   if coalesce(length(skill),0) not between 1 and 140 or coalesce(length(btrim(p_misconception)),0)>300
    then raise exception 'Confirm the topic or skill before assigning'; end if;
   if p_target not between 1 and 3 or jsonb_typeof(p_practice) is distinct from 'array'
    or jsonb_typeof(p_followup) is distinct from 'array'
    then raise exception 'Set a target and review both sets of questions'; end if;
   if jsonb_array_length(p_practice)<>3 or jsonb_array_length(p_followup)<>3
    or exists (
     select 1 from jsonb_array_elements(p_practice||p_followup) item
     where jsonb_typeof(item->'prompt') is distinct from 'string'
      or jsonb_typeof(item->'answer') is distinct from 'string'
      or coalesce(length(btrim(item->>'prompt')),0) not between 1 and 300
      or coalesce(length(btrim(item->>'answer')),0) not between 1 and 300
    ) or (select count(distinct lower(regexp_replace(item->>'prompt','[[:space:]]','','g')))
          from jsonb_array_elements(p_practice||p_followup) item)<>6
    or exists (
     select 1 from jsonb_array_elements(p_followup) item
     where lower(regexp_replace(item->>'prompt','[[:space:]]','','g')) =
      lower(regexp_replace(q.questions->p_question->>'prompt','[[:space:]]','','g'))
    ) then raise exception 'Use three distinct practice and three new follow-up questions with answers'; end if;
   if coalesce(cardinality(p_students),0)=0 then
    raise exception 'Select students with released incorrect or partial answers';
   end if;
   insert into private.noor_catch_up_batches(quiz_id,concept,question_index,mastery_target,practice,followup,skill_label,confirmed_misconception)
   values(q.id,'question:'||p_question::text,p_question,p_target,p_practice,p_followup,skill,nullif(btrim(p_misconception),'')) returning * into batch;
  end if;
  if p_students is not null then
   if batch.id is null then raise exception 'Set a mastery target and prepare questions first'; end if;
   if cardinality(p_students)=0 or exists (
    select 1 from unnest(p_students) selected(id)
    where not exists (
     select 1 from private.noor_catch_up_evidence(q,p_question) e where e.attempt_id=selected.id and e.status='practice'
    )
   ) then raise exception 'Select students with released incorrect or partial answers'; end if;
   insert into private.noor_catch_up_assignments(batch_id,source_attempt_id,original_answer,original_marks)
   select batch.id,e.attempt_id,e.answer,e.marks from private.noor_catch_up_evidence(q,p_question) e
   where e.status='practice' and e.attempt_id=any(p_students)
    and not exists (
     select 1 from private.noor_catch_up_assignments prior
     join private.noor_catch_up_batches b on b.id=prior.batch_id
     where b.quiz_id=q.id and b.question_index=p_question and prior.source_attempt_id=e.attempt_id
    )
   on conflict (batch_id,source_attempt_id) do nothing;
   if not exists(select 1 from private.noor_catch_up_assignments where batch_id=batch.id) then
    raise exception 'Selected students already have practice for this question';
   end if;
  end if;
 end if;

 if batch.id is not null then
  return jsonb_build_object('assigned',true,'target',batch.mastery_target,'question',q.questions->batch.question_index,
   'skill',coalesce(batch.skill_label,case batch.concept when 'addition_carrying' then 'Addition with carrying' else 'Subtraction with borrowing' end),
   'misconception',batch.confirmed_misconception,'students',coalesce((
    select jsonb_agg(jsonb_build_object('name',coalesce(p.full_name,'Student'),'answer',a.original_answer,
     'marks',a.original_marks,'status','practice','practice_done',a.practice_answers is not null,'followup',a.followup_score) order by p.full_name)
    from private.noor_catch_up_assignments a
    join public.noor_quiz_attempts src on src.id=a.source_attempt_id and src.quiz_id=q.id and src.institution_id=q.institution_id
    join public.institution_memberships m on m.id=src.student_membership_id and m.institution_id=q.institution_id
    left join public.profiles p on p.id=m.user_id where a.batch_id=batch.id
   ),'[]'::jsonb),
   'evidence',case when p_legacy is null then private.noor_catch_up_open_evidence(q,p_question) else '[]'::jsonb end);
 end if;

 question=q.questions->p_question;
 return jsonb_build_object('assigned',false,'question',question,
  'skill',left(coalesce(nullif(btrim(question->>'skill'),''),nullif(btrim(question->>'skill_tag'),''),nullif(btrim(question->>'topic'),'')),140),
  'students',private.noor_catch_up_open_evidence(q,p_question));
end;
$$;

create function public.noor_catch_up_tests(p_institution uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select private.noor_catch_up_tests(p_institution);
$$;

create function public.noor_catch_up_review(
 p_institution uuid,p_quiz uuid,p_question integer default null,p_legacy uuid default null,
 p_skill text default null,p_misconception text default null,p_target integer default null,
 p_practice jsonb default null,p_followup jsonb default null,p_students uuid[] default null
)
returns jsonb language sql security invoker set search_path='' as $$
 select private.noor_catch_up_review(p_institution,p_quiz,p_question,p_legacy,p_skill,p_misconception,p_target,p_practice,p_followup,p_students);
$$;

revoke all on function private.noor_catch_up_teacher(uuid,uuid,text,integer,integer,jsonb,jsonb),
 public.noor_catch_up_teacher(uuid,uuid,text,integer,integer,jsonb,jsonb),
 private.noor_catch_up_teacher_scope(public.noor_weekly_quizzes),
 private.noor_catch_up_released(public.noor_weekly_quizzes),
 private.noor_catch_up_legacy_scope(public.noor_weekly_quizzes),
 private.noor_catch_up_evidence(public.noor_weekly_quizzes,integer),
 private.noor_catch_up_open_evidence(public.noor_weekly_quizzes,integer),
 private.noor_catch_up_tests(uuid),public.noor_catch_up_tests(uuid),
 private.noor_catch_up_review(uuid,uuid,integer,uuid,text,text,integer,jsonb,jsonb,uuid[]),
 public.noor_catch_up_review(uuid,uuid,integer,uuid,text,text,integer,jsonb,jsonb,uuid[])
 from public,anon,authenticated;
grant execute on function private.noor_catch_up_tests(uuid),public.noor_catch_up_tests(uuid),
 private.noor_catch_up_review(uuid,uuid,integer,uuid,text,text,integer,jsonb,jsonb,uuid[]),
 public.noor_catch_up_review(uuid,uuid,integer,uuid,text,text,integer,jsonb,jsonb,uuid[])
 to authenticated;

-- An assignment stays with its original active student membership after promotion.
create or replace function private.noor_catch_up_student(p_institution uuid,p_batch uuid,p_stage text,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 assignment private.noor_catch_up_assignments;
 batch private.noor_catch_up_batches;
 result jsonb;
begin
 if p_batch is not null then
  select a.* into assignment
  from private.noor_catch_up_assignments a
  join private.noor_catch_up_batches b on b.id=a.batch_id
  join public.noor_weekly_quizzes q on q.id=b.quiz_id and q.institution_id=p_institution
  join public.noor_quiz_attempts src on src.id=a.source_attempt_id and src.quiz_id=q.id and src.institution_id=q.institution_id
  join public.institution_memberships m on m.id=src.student_membership_id and m.institution_id=q.institution_id
  join public.institutions i on i.id=q.institution_id and i.status='active'
  where a.batch_id=p_batch and m.user_id=auth.uid() and m.status='active' and m.role in ('student','university_student')
  for update of a;
  if not found then raise exception 'Practice is not assigned to your account' using errcode='42501'; end if;
  select * into strict batch from private.noor_catch_up_batches where id=p_batch;
  if p_stage is null or p_stage not in ('practice','followup')
   or jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'Submit all three answers'; end if;
  if jsonb_array_length(p_answers)<>3 or exists (
   select 1 from jsonb_array_elements(p_answers) answer where coalesce(length(btrim(answer #>> '{}')),0) not between 1 and 300
    or jsonb_typeof(answer) is distinct from 'string'
  ) then raise exception 'Enter three short answers'; end if;
  if batch.skill_label is null and exists (
   select 1 from jsonb_array_elements_text(p_answers) answer where btrim(answer) !~ '^[0-9]{1,6}$'
  ) then raise exception 'Enter three whole-number answers'; end if;

  if p_stage='practice' and assignment.practice_answers is null then
   update private.noor_catch_up_assignments set practice_answers=p_answers
   where batch_id=p_batch and source_attempt_id=assignment.source_attempt_id;
  elsif p_stage='followup' then
   if assignment.practice_answers is null then raise exception 'Submit practice first'; end if;
   if assignment.followup_answers is null then
    update private.noor_catch_up_assignments
    set followup_answers=p_answers,followup_score=(
     select count(*) from generate_series(0,2) n
     where case when batch.skill_label is null
      then btrim(p_answers->>n)::integer=(batch.followup->n->>'answer')::integer
      else lower(regexp_replace(btrim(p_answers->>n),'[[:space:]]+',' ','g')) =
       lower(regexp_replace(btrim(batch.followup->n->>'answer'),'[[:space:]]+',' ','g')) end
    )
    where batch_id=p_batch and source_attempt_id=assignment.source_attempt_id;
   end if;
  end if;
 end if;

 select coalesce(jsonb_agg(jsonb_build_object(
  'id',b.id,'title',q.title,'concept',b.concept,'skill',b.skill_label,'subject',q.subject_name,'target',b.mastery_target,
  'practice_done',a.practice_answers is not null,'score',a.followup_score,
  'questions',(select jsonb_agg(item->>'prompt' order by ord)
   from jsonb_array_elements(case when a.practice_answers is null then b.practice else b.followup end)
   with ordinality as question(item,ord))
 ) order by q.quiz_date desc,b.id),'[]'::jsonb)
 into result
 from private.noor_catch_up_assignments a
 join private.noor_catch_up_batches b on b.id=a.batch_id
 join public.noor_weekly_quizzes q on q.id=b.quiz_id and q.institution_id=p_institution
 join public.noor_quiz_attempts src on src.id=a.source_attempt_id and src.quiz_id=q.id and src.institution_id=q.institution_id
 join public.institution_memberships m on m.id=src.student_membership_id and m.institution_id=q.institution_id
 join public.institutions i on i.id=q.institution_id and i.status='active'
 where m.user_id=auth.uid() and m.status='active' and m.role in ('student','university_student');
 return result;
end;
$$;

