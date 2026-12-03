create table public.noor_school_report_stamps (
 institution_id uuid primary key references public.institutions(id),
 jpeg_base64 text not null check (length(jpeg_base64) between 16 and 750000 and jpeg_base64 like '/9j/%'),
 width integer not null check (width between 1 and 720),
 height integer not null check (height between 1 and 720),
 updated_at timestamptz not null default now()
);
alter table public.noor_school_report_stamps enable row level security;
revoke all on public.noor_school_report_stamps from public,anon,authenticated;
grant select,insert,update on public.noor_school_report_stamps to authenticated;
create policy report_stamp_read on public.noor_school_report_stamps for select to authenticated using (
 private.can_manage_academics(institution_id) or exists (
  select 1 from public.institution_memberships m
  where m.institution_id=noor_school_report_stamps.institution_id and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('teacher','faculty')
 )
);
create policy report_stamp_insert on public.noor_school_report_stamps for insert to authenticated with check(private.can_manage_academics(institution_id));
create policy report_stamp_update on public.noor_school_report_stamps for update to authenticated using(private.can_manage_academics(institution_id)) with check(private.can_manage_academics(institution_id));

create table public.noor_student_report_details (
 institution_id uuid not null,
 student_membership_id uuid not null,
 admission_number text check (length(admission_number)<=80),
 father_name text check (length(father_name)<=160),
 mother_name text check (length(mother_name)<=160),
 primary key(institution_id,student_membership_id),
 foreign key(student_membership_id,institution_id) references public.institution_memberships(id,institution_id)
);
alter table public.noor_student_report_details enable row level security;
revoke all on public.noor_student_report_details from public,anon,authenticated;
grant select,insert,update on public.noor_student_report_details to authenticated;
create function private.noor_can_read_student_report_details(p_school uuid,p_student uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select private.is_active_member(p_school) and (
  private.can_manage_academics(p_school) or private.is_my_membership(p_student) or exists(
   select 1 from public.academic_group_memberships student
   join public.academic_groups g on g.id=student.group_id and g.institution_id=student.institution_id
   where student.institution_id=p_school and student.membership_id=p_student
    and student.group_role='student' and student.status='active' and g.is_active
    and (private.noor_group_access(p_school,g.id,true)
     or (g.parent_group_id is not null and private.noor_group_access(p_school,g.parent_group_id,true)))
  ));
$$;
revoke all on function private.noor_can_read_student_report_details(uuid,uuid) from public,anon;
grant execute on function private.noor_can_read_student_report_details(uuid,uuid) to authenticated;
create policy student_report_details_read on public.noor_student_report_details for select to authenticated using (
 private.noor_can_read_student_report_details(institution_id,student_membership_id)
);
create policy student_report_details_insert on public.noor_student_report_details for insert to authenticated with check (
 private.can_manage_academics(institution_id) and exists (
  select 1 from public.institution_memberships m where m.id=student_membership_id and m.institution_id=noor_student_report_details.institution_id and m.role in ('student','university_student') and m.status='active'
 )
);
create policy student_report_details_update on public.noor_student_report_details for update to authenticated using (
 private.can_manage_academics(institution_id)
) with check (
 private.can_manage_academics(institution_id) and exists (
  select 1 from public.institution_memberships m where m.id=student_membership_id and m.institution_id=noor_student_report_details.institution_id and m.role in ('student','university_student') and m.status='active'
 )
);
