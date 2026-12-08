-- Complete only an existing live run, with the same lock as Start Period.
create function public.noor_complete_school_period(p_institution uuid,p_period uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 teacher uuid;
 school_day date;
begin
 select p.teacher_membership_id,(now() at time zone i.timezone)::date
 into teacher,school_day
 from public.teacher_timetable_periods p
 join public.institutions i on i.id=p.institution_id and i.status='active'
 where p.id=p_period and p.institution_id=p_institution
 and private.has_institution_role(p_institution,array['teacher','faculty'])
 and private.is_my_membership(p.teacher_membership_id);
 if not found then raise exception 'Only the assigned teacher may complete this period' using errcode='42501'; end if;

 perform pg_advisory_xact_lock(hashtextextended(teacher::text,186));
 update public.noor_daily_period_lessons
 set progress_status='completed'
 where period_id=p_period and institution_id=p_institution and lesson_date=school_day
 and progress_status='ongoing';

 if not found and not exists (
  select 1 from public.noor_daily_period_lessons
  where period_id=p_period and institution_id=p_institution and lesson_date=school_day
  and progress_status='completed'
 ) then
  raise exception 'Start this period before completing it' using errcode='22023';
 end if;
 return p_period;
end;
$$;
revoke all on function public.noor_complete_school_period(uuid,uuid) from public,anon,authenticated;
grant execute on function public.noor_complete_school_period(uuid,uuid) to authenticated;
