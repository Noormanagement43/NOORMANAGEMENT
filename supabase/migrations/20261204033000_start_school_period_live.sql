create function public.noor_start_school_period(p_institution uuid,p_period uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 chosen public.teacher_timetable_periods%rowtype;
 today date;
 previous_state text;
begin
 select p.* into chosen
 from public.teacher_timetable_periods p
 where p.id=p_period and p.institution_id=p_institution
 and private.has_institution_role(p_institution,array['teacher','faculty'])
 and private.is_my_membership(p.teacher_membership_id);
 if not found then raise exception 'Only the assigned teacher may start this period' using errcode='42501'; end if;
 select (now() at time zone i.timezone)::date into today
 from public.institutions i where i.id=p_institution and i.status='active';
 if today is null or (not chosen.repeats_daily and chosen.weekday<>extract(dow from today)) then
  raise exception 'Choose a period scheduled for today' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(chosen.teacher_membership_id::text,186));
 select progress_status into previous_state from public.noor_daily_period_lessons
 where period_id=p_period and institution_id=p_institution and lesson_date=today for update;
 if previous_state='completed' then raise exception 'This period is already complete' using errcode='22023'; end if;
 update public.noor_daily_period_lessons lesson
 set progress_status='completed'
 from public.teacher_timetable_periods period
 where lesson.period_id=period.id and lesson.institution_id=period.institution_id
 and lesson.institution_id=p_institution and lesson.lesson_date=today and lesson.progress_status='ongoing'
 and period.teacher_membership_id=chosen.teacher_membership_id and period.id<>p_period;
 insert into public.noor_daily_period_lessons(period_id,institution_id,lesson_date,progress_status)
 values(p_period,p_institution,today,'ongoing')
 on conflict(period_id,lesson_date) do update set progress_status='ongoing'
 where noor_daily_period_lessons.progress_status<>'completed';
 if not found then raise exception 'This period is already complete' using errcode='22023'; end if;
 return p_period;
end;
$$;
revoke all on function public.noor_start_school_period(uuid,uuid) from public,anon,authenticated;
grant execute on function public.noor_start_school_period(uuid,uuid) to authenticated;
