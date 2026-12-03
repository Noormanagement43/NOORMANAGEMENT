create function public.noor_save_school_setup(p_institution uuid,p_setup jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 class_id uuid; report_group uuid; class_name text:=nullif(btrim(p_setup->>'class_name'),'');
 class_path text; item jsonb; item_name text; school_zone text; day_value date; date_time timestamptz;
 subjects text[]; labels jsonb; aliases jsonb; term_key text; term_name text;
begin
 if p_institution is null or private.can_manage_academics(p_institution) is not true then
  raise exception 'Active school leadership required' using errcode='42501';
 end if;
 if jsonb_typeof(p_setup) is distinct from 'object' or pg_column_size(p_setup)>1000000 then
  raise exception 'School setup is invalid or too large';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_institution::text,91));
 select timezone into school_zone from public.institutions where id=p_institution and status='active';
 if school_zone is null then raise exception 'School is not active'; end if;
 if class_name is not null then
  class_path:=coalesce(nullif(p_setup->>'education_path',''),'school');
  if length(class_name)>160 or class_path not in ('school','university') then raise exception 'Enter a valid class name and education path'; end if;
  if nullif(p_setup->>'class_id','') is not null then raise exception 'Choose an existing class or enter a new class'; end if;
  select g.id into class_id from public.academic_groups g where institution_id=p_institution
   and group_type='class' and education_path=class_path and is_active and lower(btrim(g.name))=lower(class_name);
  if class_id is null then
   insert into public.academic_groups(institution_id,name,group_type,is_active,education_path)
   values(p_institution,class_name,'class',true,class_path) returning id into class_id;
  end if;
 elsif nullif(p_setup->>'class_id','') is not null then
  select id,education_path into class_id,class_path from public.academic_groups where institution_id=p_institution
   and id=(p_setup->>'class_id')::uuid and group_type='class' and is_active;
  if class_id is null then raise exception 'Choose a class in this school'; end if;
 end if;
 if jsonb_array_length(coalesce(p_setup->'sections','[]'))>50 then raise exception 'Use at most 50 section names'; end if;
 for item_name in select btrim(value) from jsonb_array_elements_text(coalesce(p_setup->'sections','[]')) loop
  if class_id is null or length(item_name) not between 1 and 160 then raise exception 'Choose a class and enter valid section names'; end if;
  insert into public.academic_groups(institution_id,name,group_type,parent_group_id,is_active,education_path)
   select p_institution,item_name,'section',class_id,true,class_path where not exists (
    select 1 from public.academic_groups g where g.institution_id=p_institution and g.parent_group_id=class_id and g.group_type='section' and g.is_active and lower(btrim(g.name))=lower(item_name)
   );
 end loop;
 if p_setup ? 'subjects' or p_setup ? 'exams' then
  report_group:=coalesce(nullif(p_setup->>'report_group','')::uuid,class_id);
  if report_group is null or not exists(select 1 from public.academic_groups where institution_id=p_institution and id=report_group and group_type in ('class','section') and is_active) then raise exception 'Choose the class or section for subjects and exams'; end if;
  select cfg.subject_names,cfg.exam_labels,cfg.exam_aliases into subjects,labels,aliases
   from public.noor_group_report_settings cfg where cfg.institution_id=p_institution and cfg.academic_group_id=report_group;
  labels:=coalesce(nullif(labels,'{}'),'{"weekly":"Weekly Tests","monthly":"Monthly Tests","term1":"Term 1 Exam","term2":"Term 2 Exam","term3":"Term 3 (Final)"}');
  aliases:=coalesce(aliases,'{}');
  if p_setup ? 'subjects' then
   subjects:=array(select btrim(value) from jsonb_array_elements_text(p_setup->'subjects'));
   if cardinality(subjects)>30 or exists(select 1 from unnest(subjects) s where length(s) not between 1 and 140) then raise exception 'Enter up to 30 valid subjects'; end if;
  end if;
  for term_key,term_name in select key,btrim(value) from jsonb_each_text(coalesce(p_setup->'exams','{}')) loop
   if term_key not in ('term1','term2','term3') or length(term_name) not between 1 and 90 then raise exception 'Enter valid exam names'; end if;
   aliases:=jsonb_set(aliases,array[term_key],coalesce(aliases->term_key,'[]')||jsonb_build_array(coalesce(labels->>term_key,term_name),term_name));
   labels:=jsonb_set(labels,array[term_key],to_jsonb(term_name));
  end loop;
  insert into public.noor_group_report_settings(institution_id,academic_group_id,subject_names,exam_labels,exam_aliases)
   values(p_institution,report_group,coalesce(subjects,'{}'),labels,aliases)
   on conflict(institution_id,academic_group_id) do update set subject_names=excluded.subject_names,exam_labels=excluded.exam_labels,exam_aliases=excluded.exam_aliases;
 end if;
 if jsonb_array_length(coalesce(p_setup->'slots','[]'))>20 then raise exception 'Use at most 20 periods'; end if;
 for item in select value from jsonb_array_elements(coalesce(p_setup->'slots','[]')) loop
  insert into public.institution_period_slots(institution_id,period_number,start_time,end_time)
   values(p_institution,(item->>'period_number')::smallint,(item->>'start_time')::time,(item->>'end_time')::time)
   on conflict(institution_id,period_number) do update set start_time=excluded.start_time,end_time=excluded.end_time;
 end loop;
 if jsonb_array_length(coalesce(p_setup->'calendar','[]'))>220 then raise exception 'Use at most 220 calendar dates'; end if;
 for item in select value from jsonb_array_elements(coalesce(p_setup->'calendar','[]')) loop
  day_value:=(item->>'date')::date;item_name:=btrim(item->>'title');
  if day_value is null or day_value not between date '2020-01-01' and date '2100-12-31' or coalesce(length(item_name),0) not between 1 and 180 or coalesce(item->>'kind','') not in ('holiday','working') then raise exception 'Review calendar dates and labels'; end if;
  if item->>'kind'='working' then
   insert into public.noor_calendar_day_overrides(institution_id,day,is_working,title,source,created_by)
    values(p_institution,day_value,true,item_name,case when item->>'source'='google' then 'google' else 'pdf' end,auth.uid())
    on conflict(institution_id,day) do update set is_working=true,title=excluded.title,source=excluded.source,updated_at=now();
  else
   date_time:=(day_value+time '12:00') at time zone school_zone;
   insert into public.noor_calendar_events(institution_id,created_by,title,kind,starts_at,ends_at)
    select p_institution,auth.uid(),item_name,'holiday',date_time,date_time where not exists (
     select 1 from public.noor_calendar_events e where e.institution_id=p_institution and e.academic_group_id is null and e.kind='holiday' and lower(e.title)=lower(item_name) and (e.starts_at at time zone school_zone)::date=day_value
    );
  end if;
 end loop;
 if p_setup ? 'stamp' then
  item:=p_setup->'stamp';
  insert into public.noor_school_report_stamps(institution_id,jpeg_base64,width,height)
   values(p_institution,item->>'jpeg_base64',(item->>'width')::integer,(item->>'height')::integer)
   on conflict(institution_id) do update set jpeg_base64=excluded.jpeg_base64,width=excluded.width,height=excluded.height,updated_at=now();
 end if;
 return jsonb_build_object('saved',true,'class_id',class_id);
end;
$$;
revoke all on function public.noor_save_school_setup(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.noor_save_school_setup(uuid,jsonb) to authenticated;
