-- Align targeted follow-up checks with the existing revision and next-test workflow.
create or replace function private.noor_recovery_teacher(q public.noor_weekly_quizzes)
returns boolean language sql stable set search_path='' as $$
 select private.noor_catch_up_teacher_scope(q) and private.noor_catch_up_released(q) and q.created_by=auth.uid()
 and q.teacher_membership_id=private.noor_catch_up_membership(q.institution_id,q.academic_group_id,auth.uid(),true);
$$;

create or replace function private.noor_catch_up_tests(p_institution uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(test) order by test.quiz_date desc,test.id),'[]'::jsonb)
 from (
  select q.id,q.title,q.academic_group_id,q.quiz_date,q.subject_name,q.max_marks,
   coalesce((
    select jsonb_agg(item.data || jsonb_build_object('configured_skill',concept.concept_title) order by item.ord)
    from jsonb_array_elements(q.questions) with ordinality item(data,ord)
    left join private.noor_recovery_questions r on r.quiz_id=q.id and r.question_index=item.ord-1
    left join public.assessment_concept_mapping mapped on mapped.assessment_id=q.id and mapped.question_index=item.ord-1
     and mapped.institution_id=q.institution_id
    left join public.learning_concepts concept on concept.id=coalesce(r.concept_id,mapped.concept_id)
     and concept.institution_id=q.institution_id and concept.status='approved'
   ),'[]'::jsonb) as questions,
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

create or replace function private.noor_catch_up_open_evidence(q public.noor_weekly_quizzes,p_question integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',e.attempt_id,'name',e.student_name,'answer',e.answer,
  'marks',e.marks,'status',e.status) order by e.student_name),'[]'::jsonb)
 from private.noor_catch_up_evidence(q,p_question) e
 where e.status<>'correct' and not exists (
  select 1 from private.noor_recovery_practice p where p.quiz_id=q.id and p.question_index=p_question and p.attempt_id=e.attempt_id
 ) and not exists (
  select 1 from private.noor_catch_up_assignments a
  join private.noor_catch_up_batches b on b.id=a.batch_id
  where a.source_attempt_id=e.attempt_id and b.quiz_id=q.id and b.question_index=p_question
 );
$$;

create or replace function private.noor_recovery_student(p_school uuid,p_quiz uuid,p_pos integer,p_answers jsonb)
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
  select * into submitted_practice from private.noor_recovery_practice
   where quiz_id=q.id and question_index=p_pos and attempt_id=a.id for update;
  if not found then raise exception 'Practice must be assigned by your teacher'; end if;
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
  cross join lateral (select pr.content as data) content
  where e.membership_id=actor and e.state in ('Practice suggested','Blank answer','Missing question data')
   and coalesce(cfg.disposition,'revision')='revision'
 ),'[]'::jsonb));
end;
$$;

-- Coordinate the two existing practice entrypoints for each quiz question.
create function private.noor_catch_up_exclusive_practice()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 source_quiz uuid;
 source_question integer;
begin
 if tg_table_name='noor_catch_up_assignments' then
  select quiz_id,question_index into strict source_quiz,source_question from private.noor_catch_up_batches where id=new.batch_id;
 else
  source_quiz=new.quiz_id;
  source_question=new.question_index;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(source_quiz::text||':'||source_question::text,187));
 if tg_table_name='noor_catch_up_assignments' then
  if exists (
   select 1 from private.noor_recovery_practice p where p.quiz_id=source_quiz
    and p.question_index=source_question and p.attempt_id=new.source_attempt_id
  ) then return null; end if;
 elsif exists (
  select 1 from private.noor_catch_up_assignments a
  join private.noor_catch_up_batches b on b.id=a.batch_id
  where b.quiz_id=source_quiz and b.question_index=source_question and a.source_attempt_id=new.attempt_id
 ) then return null; end if;
 return new;
end;
$$;
revoke all on function private.noor_catch_up_exclusive_practice() from public,anon,authenticated;

create trigger noor_catch_up_one_practice before insert on private.noor_catch_up_assignments
 for each row execute function private.noor_catch_up_exclusive_practice();
create trigger noor_recovery_one_practice before insert on private.noor_recovery_practice
 for each row execute function private.noor_catch_up_exclusive_practice();
