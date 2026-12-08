-- Quiz questions retain their existing format. The teacher maps each concept
-- to one source question when reviewing a Class 3 Maths weekly test.
create table private.noor_catch_up_batches (
 id uuid primary key default gen_random_uuid(),
 quiz_id uuid not null references public.noor_weekly_quizzes(id) on delete cascade,
 concept text not null check (concept in ('subtraction_borrowing','addition_carrying')),
 question_index integer not null,
 mastery_target integer not null check (mastery_target between 1 and 3),
 practice jsonb not null,
 followup jsonb not null,
 unique (quiz_id,concept)
);

create table private.noor_catch_up_assignments (
 batch_id uuid not null references private.noor_catch_up_batches(id) on delete cascade,
 source_attempt_id uuid not null references public.noor_quiz_attempts(id) on delete cascade,
 original_answer text not null,
 original_marks numeric not null,
 practice_answers jsonb,
 followup_answers jsonb,
 followup_score integer check (followup_score between 0 and 3),
 primary key (batch_id,source_attempt_id)
);
create index noor_catch_up_attempt_idx on private.noor_catch_up_assignments(source_attempt_id);
alter table private.noor_catch_up_batches enable row level security;
alter table private.noor_catch_up_assignments enable row level security;
revoke all on private.noor_catch_up_batches,private.noor_catch_up_assignments from public,anon,authenticated;

-- Exact group assignments prevent a section teacher from accessing a
-- class-wide quiz covering sibling sections.
create function private.noor_catch_up_membership(p_school uuid,p_group uuid,p_user uuid,p_teacher boolean)
returns uuid language sql stable security invoker set search_path='' as $$
 select m.id from public.institution_memberships m
 join public.institutions i on i.id=m.institution_id and i.status='active'
 join public.academic_group_memberships gm on gm.membership_id=m.id
  and gm.institution_id=m.institution_id and gm.status='active' and gm.group_id=p_group
 where m.institution_id=p_school and m.user_id=p_user and m.status='active'
 and case when p_teacher then m.role in ('teacher','faculty') and gm.group_role in ('teacher','faculty')
          else m.role in ('student','university_student') and gm.group_role='student' end
 limit 1;
$$;

create function private.noor_catch_up_quiz_scope(p_quiz public.noor_weekly_quizzes)
returns boolean language sql stable security invoker set search_path='' as $$
 select (p_quiz).assessment_kind='weekly'
 and lower(btrim((p_quiz).subject_name)) in ('math','maths','mathematics')
 and exists (
  select 1 from public.academic_groups g
  join public.academic_groups c on c.id=case when g.group_type='section' then g.parent_group_id else g.id end
   and c.institution_id=g.institution_id and c.group_type='class' and c.is_active
  where g.id=(p_quiz).academic_group_id and g.institution_id=(p_quiz).institution_id and g.is_active
   and g.group_type in ('class','section')
   and lower(btrim(c.name)) ~ '^(class[[:space:]]*|grade[[:space:]]*)?0?3$'
   and (g.group_type='section' or not exists (
    select 1 from public.academic_groups s
    where s.parent_group_id=g.id and s.institution_id=g.institution_id
     and s.group_type='section' and s.is_active
   ))
 );
$$;

create function private.noor_catch_up_candidates(p_quiz public.noor_weekly_quizzes,p_question integer)
returns table(attempt_id uuid,student_name text,answer text,marks numeric)
language sql stable security invoker set search_path='' as $$
 select a.id,coalesce(p.full_name,'Student'),response.answer,score.marks
 from public.noor_quiz_attempts a
 join public.institution_memberships m on m.id=a.student_membership_id and m.institution_id=a.institution_id
 join private.noor_quiz_keys k on k.quiz_id=a.quiz_id
 left join public.profiles p on p.id=m.user_id
 cross join lateral (select btrim(a.answers->>p_question) as answer,(p_quiz).questions->p_question as question) response
 cross join lateral (
  select case when response.question->>'type'='short' then
    case when a.reviewed_at is not null then (a.short_scores->>p_question)::numeric end
   when response.answer=k.answer_key->p_question->>'answer' then (response.question->>'marks')::numeric
   else 0 end as marks
 ) score
 where a.quiz_id=(p_quiz).id and a.institution_id=(p_quiz).institution_id and a.submitted_at is not null
  and response.answer<>'' and score.marks<(response.question->>'marks')::numeric
  and m.id=private.noor_catch_up_membership((p_quiz).institution_id,(p_quiz).academic_group_id,m.user_id,false);
$$;

create function private.noor_catch_up_teacher(
 p_institution uuid,p_quiz uuid,p_concept text,p_question integer,
 p_target integer,p_practice jsonb,p_followup jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 q public.noor_weekly_quizzes;
 batch private.noor_catch_up_batches;
begin
 select * into q from public.noor_weekly_quizzes where id=p_quiz and institution_id=p_institution;
 if not found or not coalesce(private.noor_catch_up_quiz_scope(q),false)
  or private.noor_catch_up_membership(q.institution_id,q.academic_group_id,auth.uid(),true) is null then
  raise exception 'Catch-up requires an assigned Class 3 Maths weekly test' using errcode='42501';
 end if;
 if p_concept is null or p_concept not in ('subtraction_borrowing','addition_carrying') then
  raise exception 'Choose a pilot concept';
 end if;

 if p_target is not null then
  perform pg_advisory_xact_lock(hashtextextended(q.id::text||p_concept,187));
 end if;
 select * into batch from private.noor_catch_up_batches where quiz_id=q.id and concept=p_concept;
 if batch.id is null and p_question is not null then
  if p_question<0 or p_question>=jsonb_array_length(q.questions) then
   raise exception 'Choose the original test question';
  end if;
  if p_target is not null then
   if p_target not between 1 and 3 or jsonb_typeof(p_practice) is distinct from 'array'
    or jsonb_typeof(p_followup) is distinct from 'array' then
    raise exception 'Set a target and review both sets of questions';
   end if;
   if jsonb_array_length(p_practice)<>3 or jsonb_array_length(p_followup)<>3
    or exists (
     select 1 from jsonb_array_elements(p_practice||p_followup) item
     where coalesce(length(btrim(item->>'prompt')),0) not between 1 and 300
       or coalesce(item->>'answer','') !~ '^[0-9]{1,6}$'
    ) or (select count(distinct lower(regexp_replace(item->>'prompt','[[:space:]]','','g')))
          from jsonb_array_elements(p_practice||p_followup) item)<>6
    or exists (
     select 1 from jsonb_array_elements(p_followup) item
     where lower(regexp_replace(item->>'prompt','[[:space:]]','','g')) =
      lower(regexp_replace(q.questions->p_question->>'prompt','[[:space:]]','','g'))
    ) then
    raise exception 'Use three distinct practice and three new follow-up questions with whole-number answers';
   end if;

   insert into private.noor_catch_up_batches(quiz_id,concept,question_index,mastery_target,practice,followup)
   values(q.id,p_concept,p_question,p_target,p_practice,p_followup) returning * into batch;
   insert into private.noor_catch_up_assignments(batch_id,source_attempt_id,original_answer,original_marks)
   select batch.id,attempt_id,answer,marks from private.noor_catch_up_candidates(q,p_question);
   if not found then raise exception 'No incorrect submitted answers for this question'; end if;
  end if;
 end if;

 if batch.id is not null then
  return jsonb_build_object('assigned',true,'target',batch.mastery_target,'question',q.questions->batch.question_index,
   'students',coalesce((
    select jsonb_agg(jsonb_build_object('name',coalesce(p.full_name,'Student'),'answer',a.original_answer,
     'marks',a.original_marks,'practice_done',a.practice_answers is not null,'followup',a.followup_score) order by p.full_name)
    from private.noor_catch_up_assignments a
    join public.noor_quiz_attempts src on src.id=a.source_attempt_id and src.quiz_id=q.id and src.institution_id=q.institution_id
    join public.institution_memberships m on m.id=src.student_membership_id and m.institution_id=q.institution_id
    left join public.profiles p on p.id=m.user_id
    where a.batch_id=batch.id
   ),'[]'::jsonb));
 end if;
 return jsonb_build_object('assigned',false,'question',q.questions->p_question,'students',coalesce((
  select jsonb_agg(jsonb_build_object('name',student_name,'answer',answer,'marks',marks) order by student_name)
  from private.noor_catch_up_candidates(q,p_question)
 ),'[]'::jsonb));
end;
$$;

create function private.noor_catch_up_student(p_institution uuid,p_batch uuid,p_stage text,p_answers jsonb)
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
  where a.batch_id=p_batch and private.noor_catch_up_quiz_scope(q)
   and src.student_membership_id=private.noor_catch_up_membership(q.institution_id,q.academic_group_id,auth.uid(),false)
  for update of a;
  if not found then raise exception 'Practice is not assigned to your account' using errcode='42501'; end if;
  if p_stage is null or p_stage not in ('practice','followup')
   or jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'Submit all three answers'; end if;
  if jsonb_array_length(p_answers)<>3 or exists (
   select 1 from jsonb_array_elements_text(p_answers) answer where coalesce(btrim(answer),'') !~ '^[0-9]{1,6}$'
  ) then raise exception 'Enter three whole-number answers'; end if;

  if p_stage='practice' and assignment.practice_answers is null then
   update private.noor_catch_up_assignments set practice_answers=p_answers
   where batch_id=p_batch and source_attempt_id=assignment.source_attempt_id;
  elsif p_stage='followup' then
   if assignment.practice_answers is null then raise exception 'Submit practice first'; end if;
   if assignment.followup_answers is null then
    select * into strict batch from private.noor_catch_up_batches where id=p_batch;
    update private.noor_catch_up_assignments
    set followup_answers=p_answers,followup_score=(
     select count(*) from generate_series(0,2) n
     where (p_answers->>n)::integer=(batch.followup->n->>'answer')::integer
    )
    where batch_id=p_batch and source_attempt_id=assignment.source_attempt_id;
   end if;
  end if;
 end if;

 select coalesce(jsonb_agg(jsonb_build_object(
  'id',b.id,'title',q.title,'concept',b.concept,'target',b.mastery_target,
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
 where private.noor_catch_up_quiz_scope(q)
  and src.student_membership_id=private.noor_catch_up_membership(q.institution_id,q.academic_group_id,auth.uid(),false);
 return result;
end;
$$;

create function public.noor_catch_up_teacher(
 p_institution uuid,p_quiz uuid,p_concept text,p_question integer default null,
 p_target integer default null,p_practice jsonb default null,p_followup jsonb default null
)
returns jsonb language sql security invoker set search_path='' as $$
 select private.noor_catch_up_teacher(p_institution,p_quiz,p_concept,p_question,p_target,p_practice,p_followup);
$$;

create function public.noor_catch_up_student(
 p_institution uuid,p_batch uuid default null,p_stage text default null,p_answers jsonb default null
)
returns jsonb language sql security invoker set search_path='' as $$
 select private.noor_catch_up_student(p_institution,p_batch,p_stage,p_answers);
$$;

revoke all on function private.noor_catch_up_membership(uuid,uuid,uuid,boolean),
 private.noor_catch_up_quiz_scope(public.noor_weekly_quizzes),
 private.noor_catch_up_candidates(public.noor_weekly_quizzes,integer),
 private.noor_catch_up_teacher(uuid,uuid,text,integer,integer,jsonb,jsonb),
 private.noor_catch_up_student(uuid,uuid,text,jsonb),
 public.noor_catch_up_teacher(uuid,uuid,text,integer,integer,jsonb,jsonb),
 public.noor_catch_up_student(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.noor_catch_up_teacher(uuid,uuid,text,integer,integer,jsonb,jsonb),
 private.noor_catch_up_student(uuid,uuid,text,jsonb),
 public.noor_catch_up_teacher(uuid,uuid,text,integer,integer,jsonb,jsonb),
 public.noor_catch_up_student(uuid,uuid,text,jsonb) to authenticated;
