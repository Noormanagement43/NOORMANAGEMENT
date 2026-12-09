-- Match class-wide legacy tests to explicitly assigned sections without
-- extending access to students in the teacher's sibling sections.
create function private.noor_recovery_owner_group(q public.noor_weekly_quizzes,p_group uuid)
returns boolean language sql stable set search_path='' as $$
 select coalesce(q.teacher_membership_id=private.noor_catch_up_membership(
    q.institution_id,q.academic_group_id,q.created_by,true),false)
 or exists(
  select 1 from public.academic_groups g
  join public.academic_groups parent on parent.id=g.parent_group_id and parent.institution_id=g.institution_id
   and parent.is_active and parent.group_type='class'
  where g.id=p_group and g.institution_id=q.institution_id and g.is_active
   and g.group_type='section' and parent.id=q.academic_group_id
   and q.teacher_membership_id=private.noor_catch_up_membership(q.institution_id,g.id,q.created_by,true)
 );
$$;
revoke all on function private.noor_recovery_owner_group(public.noor_weekly_quizzes,uuid)
 from public,anon,authenticated;

create or replace function private.noor_recovery_teacher(q public.noor_weekly_quizzes)
returns boolean language sql stable set search_path='' as $$
 select private.noor_recovery_scope(q) and q.created_by=auth.uid()
 and (private.noor_recovery_owner_group(q,q.academic_group_id) or exists(
  select 1 from public.academic_groups section where section.institution_id=q.institution_id
   and section.parent_group_id=q.academic_group_id
   and section.is_active and section.group_type='section'
   and private.noor_recovery_owner_group(q,section.id)
 ));
$$;

create or replace function private.noor_recovery_evidence(q public.noor_weekly_quizzes, pos integer)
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
 and private.noor_recovery_owner_group(q,g.id);
$$;

alter function private.noor_recovery_action(uuid,uuid,integer,text,jsonb)
 rename to noor_recovery_action_core;
revoke all on function private.noor_recovery_action_core(uuid,uuid,integer,text,jsonb)
 from public,anon,authenticated;

create function private.noor_recovery_action(p_school uuid,p_quiz uuid,p_pos integer,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.noor_weekly_quizzes;
begin
 if p_action in ('revision','followup') then
  select * into q from public.noor_weekly_quizzes where id=p_quiz and institution_id=p_school;
  if not found or not coalesce(private.noor_recovery_teacher(q),false)
    or not private.noor_recovery_owner_group(q,q.academic_group_id) then
   raise exception 'Use a weekly test for your assigned class or section to schedule this follow-up' using errcode='42501';
  end if;
 end if;
 return private.noor_recovery_action_core(p_school,p_quiz,p_pos,p_action,p_data);
end;
$$;
revoke all on function private.noor_recovery_action(uuid,uuid,integer,text,jsonb) from public,anon,authenticated;
grant execute on function private.noor_recovery_action(uuid,uuid,integer,text,jsonb) to authenticated;

create or replace function public.noor_recovery_action(p_school uuid,p_quiz uuid,p_pos integer,p_action text,p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select private.noor_recovery_action(p_school,p_quiz,p_pos,p_action,p_data);
$$;
