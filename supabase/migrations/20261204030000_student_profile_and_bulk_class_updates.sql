create or replace function private.noor_set_class_update_window(p_institution uuid,p_start_year integer,p_open boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare w public.noor_class_update_windows; r record; today date;
begin
 if auth.uid() is null or not private.has_institution_role(p_institution,array['principal','university_admin','academic_admin']) then raise exception 'Principal access required' using errcode='42501'; end if;
 perform public.noor_class_update_status(p_institution);
 select * into w from public.noor_class_update_windows where institution_id=p_institution for update;
 select timezone(timezone,now())::date into today from public.institutions where id=p_institution;
 if p_open is null or p_start_year is null or p_start_year<w.start_year or p_start_year>w.start_year+1 or p_start_year>extract(year from today)::int or (p_start_year>w.start_year and today<make_date(p_start_year,6,1)) then raise exception 'Choose the current session or the next session from its June start date' using errcode='22023'; end if;
 if p_start_year>w.start_year then
  for r in select membership_id from public.noor_student_year_choices where institution_id=p_institution and start_year=w.start_year loop
   perform private.noor_archive_student_year(p_institution,r.membership_id,w.start_year);
  end loop;
  update public.academic_years set is_current=false where institution_id=p_institution and is_current;
  -- Old class access stops while students select their new session placement.
  update public.academic_group_memberships gm set status='inactive' from public.institution_memberships m where gm.membership_id=m.id and gm.institution_id=p_institution and m.role in('student','university_student') and gm.group_role='student' and gm.status='active';
 end if;
 update public.academic_years set is_current=false where institution_id=p_institution and is_current;
 insert into public.academic_years(institution_id,label,start_date,end_date,is_current) values(p_institution,p_start_year::text||'-'||(p_start_year+1)::text,make_date(p_start_year,6,1),make_date(p_start_year+1,5,31),true)
 on conflict(institution_id,label) do update set is_current=true;
 update public.noor_class_update_windows set start_year=p_start_year,is_open=p_open,updated_at=now() where institution_id=p_institution;
 insert into public.noor_audit_events(institution_id,actor_id,action,metadata) values(p_institution,auth.uid(),'student.class_update_window',jsonb_build_object('start_year',p_start_year,'open',p_open));
 return public.noor_class_update_status(p_institution);
end $$;

create function private.noor_can_edit_own_student_details(p_institution uuid,p_membership uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.institution_memberships
  where id=p_membership and institution_id=p_institution and user_id=auth.uid()
    and status='active' and role in ('student','university_student')
 ) and private.is_active_member(p_institution);
$$;
revoke all on function private.noor_can_edit_own_student_details(uuid,uuid) from public,anon;
grant execute on function private.noor_can_edit_own_student_details(uuid,uuid) to authenticated;

create policy student_own_report_details_insert on public.noor_student_report_details
 for insert to authenticated with check(private.noor_can_edit_own_student_details(institution_id,student_membership_id));
create policy student_own_report_details_update on public.noor_student_report_details
 for update to authenticated using(private.noor_can_edit_own_student_details(institution_id,student_membership_id))
 with check(private.noor_can_edit_own_student_details(institution_id,student_membership_id));

create function private.noor_move_student_group(p_institution uuid,p_source uuid,p_class uuid,p_section uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare
 actor public.institution_memberships;
 source_group public.academic_groups;
 session public.noor_class_update_windows;
 students uuid[];
 affected integer;
begin
 select * into actor from public.institution_memberships
 where institution_id=p_institution and user_id=auth.uid() and status='active';
 if actor.id is null or not private.is_active_member(p_institution) then
  raise exception 'Active school membership required' using errcode='42501';
 end if;

 select * into session from public.noor_class_update_windows where institution_id=p_institution for update;
 if not coalesce(session.is_open,false) then
  raise exception 'Ask your principal to open class and section updates' using errcode='42501';
 end if;

 select * into source_group from public.academic_groups
 where id=p_source and institution_id=p_institution and group_type in ('class','section') and is_active;
 if source_group.id is null then raise exception 'Choose an active source group'; end if;
 if actor.role not in ('principal','university_admin','academic_admin') and (
  actor.role not in ('teacher','faculty') or source_group.homeroom_teacher_membership_id is distinct from actor.id
 ) then raise exception 'Only the assigned class teacher can move this group' using errcode='42501'; end if;

 if not exists(select 1 from public.academic_groups where id=p_class and institution_id=p_institution and group_type='class' and is_active)
 or (p_section is null and exists(select 1 from public.academic_groups where parent_group_id=p_class and institution_id=p_institution and group_type='section' and is_active))
 or (p_section is not null and not exists(select 1 from public.academic_groups where id=p_section and institution_id=p_institution and parent_group_id=p_class and group_type='section' and is_active))
 then raise exception 'Choose an active destination class and its section'; end if;

 select array(
  select m.id from public.institution_memberships m
  left join public.noor_student_year_choices current_choice on current_choice.membership_id=m.id and current_choice.start_year=session.start_year
  left join public.noor_student_year_choices previous_choice on previous_choice.membership_id=m.id and previous_choice.start_year=session.start_year-1
  where m.institution_id=p_institution and m.status='active' and m.role in ('student','university_student')
    and (
     exists(select 1 from public.academic_group_memberships gm where gm.institution_id=p_institution and gm.membership_id=m.id and gm.group_id=p_source and gm.group_role='student' and gm.status='active')
     or (current_choice.membership_id is null and p_source=case when source_group.group_type='section' then previous_choice.section_id else previous_choice.class_id end)
    )
    and (current_choice.class_id is distinct from p_class or current_choice.section_id is distinct from p_section)
  order by m.id for update of m
 ) into students;

 affected=cardinality(students);
 if affected=0 then return 0; end if;
 update public.academic_group_memberships set status='inactive'
 where institution_id=p_institution and membership_id=any(students) and group_role='student' and status='active'
 and group_id in (select id from public.academic_groups where institution_id=p_institution and group_type in ('class','section'));
 insert into public.academic_group_memberships(institution_id,group_id,membership_id,group_role,status)
 select p_institution,g.id,m.id,'student','active'
 from unnest(students) m(id) cross join unnest(array[p_class,p_section]) g(id)
 where g.id is not null
 on conflict(group_id,membership_id) do update set status='active',group_role='student';
 insert into public.noor_student_year_choices(institution_id,membership_id,start_year,class_id,section_id)
 select p_institution,m.id,session.start_year,p_class,p_section from unnest(students) m(id)
 on conflict(membership_id,start_year) do update set class_id=excluded.class_id,section_id=excluded.section_id,saved_at=now();
 insert into public.noor_audit_events(institution_id,actor_id,action,entity_id,metadata)
 values(p_institution,auth.uid(),'student.class_group_moved',p_source,jsonb_build_object('year',session.start_year,'count',affected,'class',p_class,'section',p_section));
 return affected;
end $$;
create function public.noor_move_student_group(p_institution uuid,p_source uuid,p_class uuid,p_section uuid)
returns integer language sql security invoker set search_path='' as $$
 select private.noor_move_student_group(p_institution,p_source,p_class,p_section);
$$;
revoke all on function public.noor_move_student_group(uuid,uuid,uuid,uuid),private.noor_move_student_group(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.noor_move_student_group(uuid,uuid,uuid,uuid),private.noor_move_student_group(uuid,uuid,uuid,uuid) to authenticated;
