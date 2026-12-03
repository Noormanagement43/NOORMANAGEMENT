create table public.noor_signed_annual_reports (
 institution_id uuid not null references public.institutions(id),
 student_membership_id uuid not null,
 academic_group_id uuid not null,
 report_type text not null check (report_type in ('marks','attendance')),
 year_start date not null,
 year_end date not null check (year_end >= year_start),
 issued_by uuid not null,
 issued_at timestamptz not null default now(),
 pdf_base64 text not null check (length(pdf_base64) between 12 and 2000000),
 primary key (institution_id,student_membership_id,report_type,year_start,year_end),
 foreign key (student_membership_id,institution_id) references public.institution_memberships(id,institution_id),
 foreign key (issued_by,institution_id) references public.institution_memberships(id,institution_id),
 foreign key (academic_group_id,institution_id) references public.academic_groups(id,institution_id)
);
alter table public.noor_signed_annual_reports enable row level security;
revoke all on public.noor_signed_annual_reports from public,anon,authenticated;
grant select on public.noor_signed_annual_reports to authenticated;
create policy signed_report_student_read on public.noor_signed_annual_reports for select to authenticated
 using (
  private.noor_feature_enabled(institution_id,'annual_cards') and exists (
   select 1 from public.institution_memberships m
   where m.id=student_membership_id and m.institution_id=noor_signed_annual_reports.institution_id
   and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('student','university_student')
  )
 );

create function public.noor_publish_signed_annual_report(
 p_institution uuid,p_group uuid,p_student uuid,p_type text,p_start date,p_end date,p_pdf text
) returns timestamptz language plpgsql security definer set search_path='' as $$
declare teacher_id uuid; issued timestamptz;
begin
 select m.id into teacher_id
 from public.institution_memberships m
 join public.academic_group_memberships gm on gm.membership_id=m.id and gm.institution_id=m.institution_id
 join public.academic_groups g on g.id=gm.group_id and g.institution_id=m.institution_id
 where m.institution_id=p_institution and m.user_id=(select auth.uid())
 and m.status='active' and m.role in ('teacher','faculty')
 and gm.group_id=p_group and gm.status='active' and gm.group_role in ('teacher','faculty')
 and g.is_active and (g.homeroom_teacher_membership_id is null or g.homeroom_teacher_membership_id=m.id);
 if teacher_id is null or not private.noor_feature_enabled(p_institution,'annual_cards') or not exists (
  select 1 from public.institution_memberships m
  join public.academic_group_memberships gm on gm.membership_id=m.id and gm.institution_id=m.institution_id
  join public.academic_groups g on g.id=gm.group_id and g.institution_id=m.institution_id
  where m.id=p_student and m.institution_id=p_institution and m.role in ('student','university_student')
  and m.status='active' and gm.status='active' and gm.group_role='student' and g.is_active
  and (g.id=p_group or g.parent_group_id=p_group)
 ) then raise exception 'Only the assigned class teacher may publish to this student' using errcode='42501'; end if;
 if p_type is null or p_type not in ('marks','attendance') or p_start is null or p_end is null
  or p_end<p_start or p_end-p_start>370 or p_pdf is null or length(p_pdf)>2000000
  or p_pdf not like 'JVBERi0%' or octet_length(decode(p_pdf,'base64'))<100 then
  raise exception 'Invalid report period or PDF' using errcode='22023';
 end if;
 insert into public.noor_signed_annual_reports
 (institution_id,student_membership_id,academic_group_id,report_type,year_start,year_end,issued_by,pdf_base64)
 values(p_institution,p_student,p_group,p_type,p_start,p_end,teacher_id,p_pdf)
 on conflict (institution_id,student_membership_id,report_type,year_start,year_end)
 do update set academic_group_id=excluded.academic_group_id,issued_by=excluded.issued_by,
 pdf_base64=excluded.pdf_base64,issued_at=now()
 returning issued_at into issued;
 return issued;
end;
$$;
revoke all on function public.noor_publish_signed_annual_report(uuid,uuid,uuid,text,date,date,text) from public,anon,authenticated;
grant execute on function public.noor_publish_signed_annual_report(uuid,uuid,uuid,text,date,date,text) to authenticated;
