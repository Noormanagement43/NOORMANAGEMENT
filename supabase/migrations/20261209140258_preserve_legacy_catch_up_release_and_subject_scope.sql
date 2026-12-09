-- Keep the unified release and subject checks, including the section-level
-- timetable for the author of a historical class-wide paper.
create or replace function private.noor_recovery_owner_group(q public.noor_weekly_quizzes,p_group uuid)
returns boolean language sql stable set search_path='' as $$
 select coalesce(q.teacher_membership_id=private.noor_catch_up_membership(
    q.institution_id,q.academic_group_id,q.created_by,true),false)
 or exists(
  select 1 from public.academic_groups section
  join public.academic_groups parent on parent.id=section.parent_group_id and parent.institution_id=section.institution_id
   and parent.is_active and parent.group_type='class'
  join public.teacher_timetable_periods period on period.institution_id=section.institution_id
   and period.academic_group_id=section.id and period.teacher_membership_id=q.teacher_membership_id
   and lower(btrim(period.subject_name))=lower(btrim(q.subject_name))
  left join public.noor_group_report_settings section_config on section_config.institution_id=section.institution_id
   and section_config.academic_group_id=section.id
  left join public.noor_group_report_settings class_config on class_config.institution_id=section.institution_id
   and class_config.academic_group_id=section.parent_group_id
  left join public.noor_report_settings school_config on school_config.institution_id=section.institution_id
  cross join lateral (
   select coalesce(nullif(section_config.subject_names,'{}'),nullif(class_config.subject_names,'{}'),
    nullif(school_config.subject_names,'{}')) as subjects
  ) configured
  where section.id=p_group and section.institution_id=q.institution_id and parent.id=q.academic_group_id
   and section.is_active and section.group_type='section'
   and q.teacher_membership_id=private.noor_catch_up_membership(q.institution_id,section.id,q.created_by,true)
   and (configured.subjects is null or exists(
    select 1 from unnest(configured.subjects) subject where lower(btrim(subject))=lower(btrim(q.subject_name))
   ))
 );
$$;

create or replace function private.noor_recovery_teacher(q public.noor_weekly_quizzes)
returns boolean language sql stable set search_path='' as $$
 select private.noor_recovery_scope(q) and private.noor_catch_up_released(q) and q.created_by=auth.uid()
 and (case when private.noor_recovery_owner_group(q,q.academic_group_id) then private.noor_catch_up_teacher_scope(q)
  else exists(
   select 1 from public.academic_groups section
   where section.institution_id=q.institution_id and section.parent_group_id=q.academic_group_id
    and section.is_active and section.group_type='section'
    and private.noor_recovery_owner_group(q,section.id)
  ) end);
$$;
